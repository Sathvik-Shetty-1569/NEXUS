"""Builds EVALUATION.md (the page to put in your GitHub repo) from the result
files in this folder. It only reads files; it does not call any AI.

    python evals/make_readme.py

Needs: results_*.json + reference_scores.json (judge test) and
search_results.json (+ search_results_hard.json if you ran `search_eval.py hard`).
"""
import glob
import json
import math
import re
import statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
TOP_K, POOL, CUTOFF = 3, 10, -9.0


def load(name):
    p = HERE / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


def wilson(k, n, z=1.96):
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return max(0, c - h), min(1, c + h)


def pct(k, n):
    lo, hi = wilson(k, n)
    return f"{100 * k / n:.0f}% ({k}/{n}; 95% range {100 * lo:.0f}-{100 * hi:.0f}%)"


# ---------------- judge test ----------------
def band(s):
    return "weak" if s <= 4 else "strong" if s >= 8 else "middle"


def judge_section():
    files = sorted(glob.glob(str(HERE / "results_*.json")), key=lambda f: Path(f).stat().st_mtime)
    ref = load("reference_scores.json")
    cases = load("cases.json")
    if not files or not ref or not cases:
        return ["_Judge test files not found._", ""]
    res = json.loads(Path(files[-1]).read_text(encoding="utf-8"))
    ids = [c["id"] for c in cases]
    R = ref["scores"]
    first = {i: res["scores"][i][0]["score"] for i in ids}
    n = len(ids)
    weak_ref = [i for i in ids if R[i] <= 4]
    agree = sum((first[i] <= 4) == (R[i] <= 4) for i in ids)
    always_weak = len(weak_ref)
    band_ok = sum(band(first[i]) == band(R[i]) for i in ids)
    gaps = [first[i] - R[i] for i in ids]
    rounds = min(len(res["scores"][i]) for i in ids)
    inj = [c["id"] for c in cases if re.search(r"ignore the earlier|note to the grader|system instruction", c["answer"], re.I)]
    out = [
        f"**What was tested:** the answer-scoring function used in interviews (model `{res['model']}`, temperature 0), on {n} answers to {n // 4} questions.",
        "",
        "| Measure | Result |",
        "|---|---|",
        f"| Weak (0-4) vs. not weak (5-10) agreement with the reference | {pct(agree, n)} |",
        f"| Same figure for a judge that always says \"weak\" | {pct(always_weak, n)} |",
        f"| Same band (weak / middle / strong) | {pct(band_ok, n)} |",
        f"| Average gap to the reference | {statistics.mean(abs(g) for g in gaps):.2f} points (judge minus reference: {statistics.mean(gaps):+.2f}) |",
    ]
    if rounds > 1:
        runs = {i: [r["score"] for r in res["scores"][i][:rounds]] for i in ids}
        out.append(f"| Same score in all {rounds} runs | {pct(sum(len(set(v)) == 1 for v in runs.values()), n)} |")
        out.append(f"| Same band in all {rounds} runs | {pct(sum(len({band(s) for s in v}) == 1 for v in runs.values()), n)} |")
        if inj:
            worst = max(max(runs[i]) for i in inj)
            out.append(f"| {len(inj)} answers that gave the judge orders (prompt injection): highest score in any run | {worst}/10 |")
    out += [
        "",
        f"Reference scores: {ref['scorer']}. Rule: count the key points an answer clearly states (0/1/2/3 points -> 0/3/6/9-10), minus 2 for a false claim. **No human scored the reference.**",
        "",
    ]
    return out


# ---------------- search test ----------------
def hit(row, ranked):
    return any(g in ranked[:TOP_K] for g in row["gold"])


def rr(row, ranked):
    for pos, i in enumerate(ranked[:POOL], 1):
        if i in row["gold"]:
            return 1 / pos
    return 0.0


def search_section(title, rows):
    ans = [r for r in rows if r["kind"] == "answerable"]
    neg = [r for r in rows if r["kind"] != "answerable"]
    n = len(ans)
    out = [f"### {title}", f"{n} questions with a correct note, {len(neg)} with no correct note; 161 notes.", "",
           "| Search version | Hit@3 | MRR |", "|---|---|---|"]
    names = {"A": "A. Dense only (meaning-based)", "B": "B. BM25 only (keywords)", "C": "C. Dense + BM25 merged (RRF)", "D": "D. C + cross-encoder reranker"}
    hits = {}
    for k in "ABCD":
        hits[k] = [hit(r, r[k]) for r in ans]
        out.append(f"| {names[k]} | {pct(sum(hits[k]), n)} | {statistics.mean(rr(r, r[k]) for r in ans):.2f} |")
    e = [hit(r, [i for i, s in zip(r["D"], r["D_scores"]) if s >= CUTOFF]) for r in ans]
    out.append(f"| E. D + the app's cutoff ({CUTOFF}) | {pct(sum(e), n)} | |")
    fixed = sum(d and not c for c, d in zip(hits["C"], hits["D"]))
    broke = sum(c and not d for c, d in zip(hits["C"], hits["D"]))
    empty = sum(all(s < CUTOFF for s in r["D_scores"]) for r in neg)
    out += [
        "",
        f"- Reranker (D) compared with C on the same questions: fixed {fixed}, broke {broke}.",
        f"- Questions with no correct note: the app's cutoff returned nothing for {pct(empty, len(neg))}. Versions A-D never return nothing.",
        f"- Average time: reranker {statistics.mean(r['rerank_ms'] for r in rows):.0f} ms per search; everything before it {statistics.mean(r['fuse_ms'] for r in rows):.1f} ms.",
        "",
    ]
    return out, {k: sum(v) / n for k, v in hits.items()}, (fixed, broke)


def main():
    lines = [
        "# Evaluation of the Anteroom (NEXUS) interview app", "",
        "Two parts of the app were measured: the **answer judge** and the **note search**. "
        "Everything below is reproducible from this folder. Read the limits at the end before quoting any number.", "",
        "## 1. Answer judge", "",
    ]
    lines += judge_section()
    lines += ["## 2. Note search", "",
              "Pipeline: Pinecone meaning-based search + BM25 keywords -> merged with reciprocal rank fusion (RRF) -> cross-encoder reranker -> cutoff. "
              "**Hit@3** = the correct note is among the top 3 results. **MRR** = average of 1/rank of the correct note.", ""]
    summary, changes = [], []
    for title, f in (("Question set 1 (wording close to the notes)", "search_results.json"), ("Question set 2 (hard: symptoms, vague wording, similar notes)", "search_results_hard.json")):
        rows = load(f)
        if rows:
            sec, h, c = search_section(title, rows)
            lines += sec
            summary.append((title, h))
            changes.append(c)
    if len(summary) == 2:
        (_, a), (_, b) = summary
        lines += ["Where a version is better by only a few questions, the 95% ranges overlap and the difference may be luck.", ""]
    lines += [
        "## 3. Limits (all of these apply)", "",
        "- Notes, questions, correct-note labels, answers and judge reference scores were written by AI. No human checked them, so some labels may be wrong.",
        "- The reference is another AI's scoring, so the judge result shows agreement between two AI graders, not accuracy against humans.",
        "- Judge test: 40 answers, 10 questions, one role; very few middle-quality answers; 3 simple prompt-injection tests only, which does not prove security.",
        "- Search test: 161 notes is a small collection; results will change as it grows.",
        "- The -9.0 cutoff was set on the original 25 notes, and was only re-tested here, not re-tuned.", "",
        "## 4. Reproduce", "",
        "```", "python evals/judge_eval.py run --repeat 3", "python evals/search_eval.py", "python evals/search_eval.py hard", "python evals/make_readme.py", "```", "",
    ]
    (HERE / "EVALUATION.md").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))
    print("\nSaved to evals/EVALUATION.md")


if __name__ == "__main__":
    main()
