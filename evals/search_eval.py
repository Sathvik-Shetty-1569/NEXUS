"""Measures how well Anteroom's search finds the right note.

Run from the Nexus folder (PostgreSQL is NOT needed):
    python evals/search_eval.py          # first question set (easier)
    python evals/search_eval.py hard     # second question set (harder wording)

It loads evals/notes.json (161 notes) in memory, so it does not change your
Pinecone index or your database. Dense search is done locally with the same
embedding model and exact cosine similarity (Pinecone gives the same ranking
at this size). BM25, RRF and the reranker are the app's own code and settings.

Versions compared:
    A  dense only            B  BM25 only            C  dense + BM25 + RRF
    D  C + cross-encoder reranker (no cutoff)         E  D + the app's cutoff (what the app uses)
"""
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

import numpy as np
from rank_bm25 import BM25Okapi

from app.rag.retriever import (
    RELEVANCE_THRESHOLD,
    _reciprocal_rank_fusion,
    get_embedder,
    get_reranker,
)

POOL = 10   # same as the app: candidates passed on from each stage
TOP_K = 3   # the app gives the interviewer 3 notes


def wilson(k, n, z=1.96):
    """95% range for a percentage; with few questions it is wide."""
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (max(0.0, c - h), min(1.0, c + h))


def main():
    suffix = "_hard" if len(sys.argv) > 1 and sys.argv[1] == "hard" else ""
    notes = json.loads((HERE / "notes.json").read_text(encoding="utf-8"))
    questions = json.loads((HERE / f"search_questions{suffix}.json").read_text(encoding="utf-8"))
    ids = [n["id"] for n in notes]
    texts = {n["id"]: n["text"] for n in notes}

    print(f"Loading models... ({len(notes)} notes, {len(questions)} questions)")
    embedder, reranker = get_embedder(), get_reranker()
    doc_vecs = np.array(embedder.encode([texts[i] for i in ids]), dtype=float)
    doc_vecs /= np.linalg.norm(doc_vecs, axis=1, keepdims=True)
    bm25 = BM25Okapi([texts[i].lower().split() for i in ids])

    rows = []
    for n, q in enumerate(questions, 1):
        query = q["q"]
        qv = np.array(embedder.encode(query), dtype=float)
        qv /= np.linalg.norm(qv)
        dense = [(ids[j], texts[ids[j]]) for j in np.argsort(-(doc_vecs @ qv))[:POOL]]

        t0 = time.perf_counter()
        scores = bm25.get_scores(query.lower().split())
        order = np.argsort(-scores)[:POOL]
        sparse = [(ids[j], texts[ids[j]]) for j in order if scores[j] > 0]
        fused = _reciprocal_rank_fusion([dense, sparse])[:POOL]
        t_fuse = time.perf_counter() - t0

        t0 = time.perf_counter()
        rr = reranker.predict([[query, t] for _, t in fused])
        t_rerank = time.perf_counter() - t0
        reranked = sorted(zip([i for i, _ in fused], [float(s) for s in rr]), key=lambda p: p[1], reverse=True)

        rows.append({
            "id": q["id"], "q": query, "kind": q["kind"], "split": q["split"], "gold": q["notes"],
            "A": [i for i, _ in dense], "B": [i for i, _ in sparse], "C": [i for i, _ in fused],
            "D": [i for i, _ in reranked], "D_scores": [round(s, 2) for _, s in reranked],
            "fuse_ms": t_fuse * 1000, "rerank_ms": t_rerank * 1000,
        })
        if n % 25 == 0:
            print(f"  {n}/{len(questions)} questions searched")

    (HERE / f"search_results{suffix}.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    text = report(rows)
    (HERE / f"search_report{suffix}.txt").write_text(text, encoding="utf-8")
    print("\n" + text + f"Saved to evals/search_report{suffix}.txt")


def rank_of(gold, ranked):
    for pos, i in enumerate(ranked, 1):
        if i in gold:
            return pos
    return None


def hit(row, key, cutoff=None):
    ranked = row[key]
    if cutoff is not None:
        ranked = [i for i, s in zip(row["D"], row["D_scores"]) if s >= cutoff]
    return rank_of(row["gold"], ranked[:TOP_K]) is not None


def mrr(rows, key):
    return sum((1 / r) if (r := rank_of(x["gold"], x[key][:POOL])) else 0.0 for x in rows) / len(rows)


def empty_ok(row, cutoff):
    return not any(s >= cutoff for s in row["D_scores"])


def best_cutoff(rows):
    """Cutoff that gives the best average of 'finds the note' and 'stays empty
    when there is none', chosen on the tuning questions only."""
    ans = [r for r in rows if r["kind"] == "answerable"]
    neg = [r for r in rows if r["kind"] != "answerable"]
    best = None
    for c in sorted({s for r in rows for s in r["D_scores"]}):
        score = (sum(hit(r, "D", c) for r in ans) / len(ans) + sum(empty_ok(r, c) for r in neg) / len(neg)) / 2
        if best is None or score > best[0] + 1e-9:
            best = (score, c)
    return best[1]


def pct(k, n):
    lo, hi = wilson(k, n)
    return f"{k}/{n} = {100 * k / n:.0f}%  (95% range {100 * lo:.0f}-{100 * hi:.0f}%)"


def section(rows, title, cutoff):
    ans = [r for r in rows if r["kind"] == "answerable"]
    neg = [r for r in rows if r["kind"] != "answerable"]
    out = [f"{title}: {len(ans)} answerable + {len(neg)} no-note questions", ""]
    out.append("Version                         Hit@3 (note in top 3)                      MRR")
    names = {"A": "A  dense only", "B": "B  BM25 only", "C": "C  dense + BM25 + RRF", "D": "D  C + reranker"}
    for k in "ABCD":
        out.append(f"  {names[k]:<28}  {pct(sum(hit(r, k) for r in ans), len(ans)):<48} {mrr(ans, k):.2f}")
    e = sum(hit(r, "D", RELEVANCE_THRESHOLD) for r in ans)
    out.append(f"  {'E  D + app cutoff ' + str(RELEVANCE_THRESHOLD):<28}  {pct(e, len(ans))}")
    out.append("")
    cw = sum(hit(r, "C") and not hit(r, "D") for r in ans)
    dw = sum(hit(r, "D") and not hit(r, "C") for r in ans)
    out.append(f"Reranker effect on the same questions: fixed {dw}, broke {cw}")
    out.append("")
    out.append("When the right answer is 'no note' (should return nothing):")
    out.append(f"  A-D always return notes, so 0 correct.")
    out.append(f"  E, cutoff {RELEVANCE_THRESHOLD} (the app's)   : {pct(sum(empty_ok(r, RELEVANCE_THRESHOLD) for r in neg), len(neg))}")
    if cutoff is not None:
        out.append(f"  E, cutoff {cutoff:.2f} (best on tuning set): {pct(sum(empty_ok(r, cutoff) for r in neg), len(neg))}"
                   f"   Hit@3 {pct(sum(hit(r, 'D', cutoff) for r in ans), len(ans))}")
    return out


def report(rows):
    tune = [r for r in rows if r["split"] == "tune"]
    test = [r for r in rows if r["split"] == "test"]
    cut = best_cutoff(tune)
    lines = [
        "ANTEROOM SEARCH TEST",
        f"{len(rows)} questions over {len({i for r in rows for i in r['gold']})} labelled notes, 161 notes in the collection.",
        "Notes and questions were written by an AI and not checked by a human; labels may contain mistakes.",
        f"Cutoff tuned on the tuning half only: {cut:.2f}. The TEST half below is the one to quote.",
        "",
    ]
    lines += section(test, "TEST half (quote this)", cut) + ["", "-" * 80, ""]
    lines += section(tune, "TUNING half (cutoff was chosen here, do not quote)", cut) + ["", "-" * 80, ""]
    ans = [r for r in rows if r["kind"] == "answerable"]
    lines += [
        f"Speed (average over {len(rows)} searches): fusion {sum(r['fuse_ms'] for r in rows) / len(rows):.1f} ms, "
        f"reranker {sum(r['rerank_ms'] for r in rows) / len(rows):.1f} ms",
        "", "Questions where D (full search) missed the right note:",
    ]
    for r in [r for r in ans if not hit(r, "D")][:25]:
        lines.append(f"  {r['id']} {r['q']!r}  right: {r['gold']}  got: {r['D'][:3]}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    main()
