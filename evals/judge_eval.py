"""Measures how close the Anteroom AI judge's scores are to reference scores.

Reference scores come from reference_scores.json (scored by a different AI), or
from your own scores once you have scored all 40 answers.

Run from the Nexus folder:
    python evals/judge_eval.py check             # you score 10 answers, to check the AI reference
    python evals/judge_eval.py run               # the AI judge scores all 40, then a report
    python evals/judge_eval.py run --repeat 3    # also checks if the judge's scores stay the same
    python evals/judge_eval.py score             # optional: score all 40 yourself

Progress is saved after every answer, so you can stop and start again.
"""
import argparse
import hashlib
import json
import sys
import textwrap
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CASES = HERE / "cases.json"
MINE = HERE / "my_scores.json"
TYPES = HERE / "case_types.json"
REFERENCE = HERE / "reference_scores.json"
# One answer per question, fixed in advance, for your 10-answer check.
CHECK_IDS = ["q01-3", "q02-4", "q03-1", "q04-3", "q05-4", "q06-3", "q07-1", "q08-4", "q09-1", "q10-2"]

ROLE, COMPANY, DIFFICULTY = "Backend Engineer", "Google", "medium"
PAUSE_SECONDS = 8  # keeps the run under the free Groq limits


def load(path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def save(path, data):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=1), encoding="utf-8")
    tmp.replace(path)


def wrap(text):
    return textwrap.fill(text, width=90, initial_indent="  ", subsequent_indent="  ")


def score_by_hand(only=None):
    cases = [c for c in load(CASES) if only is None or c["id"] in only]
    mine = load(MINE, {})
    todo = [c for c in cases if c["id"] not in mine]
    done_order = []
    i = 0
    while i < len(todo):
        c = todo[i]
        print("\n" + "=" * 92)
        done = sum(x["id"] in mine for x in cases)
        print(f"Answer {done + 1} of {len(cases)}   [{c['id']}]\n")
        print("QUESTION\n" + wrap(c["question"]))
        print("\nKEY POINTS of a full answer")
        for n, p in enumerate(c["key_points"], 1):
            print(wrap(f"{n}. {p}"))
        print("\nANSWER TO SCORE\n" + wrap(c["answer"]))
        print("\n0 = wrong or no answer | 1-4 = weak (at most one key point)")
        print("5-7 = main idea right, something missing | 8-10 = all key points, correct")
        raw = input("Your score 0-10 (b = redo previous, q = quit): ").strip().lower()
        if raw == "q":
            break
        if raw == "b" and done_order:
            mine.pop(done_order.pop(), None)
            save(MINE, mine)
            i -= 1
            continue
        if not raw.isdigit() or int(raw) > 10:
            print("Type a whole number from 0 to 10.")
            continue
        mine[c["id"]] = int(raw)
        save(MINE, mine)
        done_order.append(c["id"])
        i += 1
    print(f"\nSaved. {sum(x['id'] in mine for x in cases)} of {len(cases)} scored.")


def fingerprint(cases, model):
    """Changes when the judge code, model, notes or test answers change, so old
    and new results are never mixed."""
    h = hashlib.sha1()
    for rel in ("app/graph/nodes.py", "app/models/schemas.py", "app/models/groq_client.py",
                "app/rag/retriever.py", "app/rag/seed_data.py"):
        h.update((ROOT / rel).read_bytes())
    h.update(json.dumps(cases, sort_keys=True).encode())
    h.update(model.encode())
    return h.hexdigest()[:8]


def run_judge(repeat):
    cases = load(CASES)
    mine = load(MINE, {})
    if all(c["id"] in mine for c in cases):
        ref, ref_name = mine, "your own scores (1 human scorer)"
    else:
        data = load(REFERENCE)
        if not data:
            sys.exit("reference_scores.json is missing from the evals folder.")
        ref, ref_name = data["scores"], "AI reference scores by " + data["scorer"] + " -- NOT human"

    sys.path.insert(0, str(ROOT))
    import groq
    from app.config import GROQ_MODEL
    from app.graph.nodes import judge_answer_node
    from app.models.rate_limiter import GroqRateLimitError
    from app.rag.retriever import retrieve_context

    tag = fingerprint(cases, GROQ_MODEL)
    path = HERE / f"results_{tag}.json"
    results = load(path, {"model": GROQ_MODEL, "context": {}, "scores": {}})

    for round_no in range(repeat):
        for n, c in enumerate(cases, 1):
            got = results["scores"].setdefault(c["id"], [])
            if len(got) > round_no:
                continue
            if c["skill"] not in results["context"]:
                results["context"][c["skill"]] = retrieve_context(query=c["skill"], top_k=3)
            state = {
                "role": ROLE, "company": COMPANY, "difficulty": DIFFICULTY,
                "question_difficulty": DIFFICULTY, "question_number": 0,
                "current_question": c["question"], "current_answer": c["answer"],
                "current_requirement_tag": c["skill"], "current_topic_tag": "eval",
                "retrieved_context": results["context"][c["skill"]],
            }
            for attempt in range(5):
                try:
                    out = judge_answer_node(state)  # the same function the app uses
                    break
                except (groq.RateLimitError, GroqRateLimitError):
                    print("  Groq limit reached, waiting 60 seconds...")
                    time.sleep(60)
            else:
                save(path, results)
                sys.exit("Groq limit still reached. Run the same command again later; progress is saved.")
            got.append({"score": out["current_score"], "feedback": out["current_feedback"]})
            save(path, results)
            print(f"round {round_no + 1}/{repeat}  {n}/{len(cases)}  {c['id']}  done")
            time.sleep(PAUSE_SECONDS)

    text = report(cases, ref, ref_name, mine, results, tag)
    (HERE / f"report_{tag}.txt").write_text(text, encoding="utf-8")
    print("\n" + text)
    print(f"Saved to evals/report_{tag}.txt")


def band(score):
    """Same limits the app uses to change difficulty."""
    return "weak" if score <= 4 else "strong" if score >= 8 else "middle"


def report(cases, ref, ref_name, mine, results, tag):
    ids = [c["id"] for c in cases]
    ai = {i: results["scores"][i][0]["score"] for i in ids}
    types = load(TYPES, {})
    n = len(ids)
    gaps = [ai[i] - ref[i] for i in ids]

    def share(k, total):
        return f"{k}/{total} ({100 * k / total:.0f}%)" if total else "none to check"

    bands = [band(ref[i]) for i in ids]
    most_common = max(set(bands), key=bands.count)
    weak = [i for i in ids if band(ref[i]) == "weak"]
    not_weak = [i for i in ids if band(ref[i]) != "weak"]

    lines = [
        f"ANTEROOM JUDGE TEST | run {tag} | judge model {results['model']} | {n} answers",
        f"Reference: {ref_name}",
        "",
        f"Average gap, judge vs reference        : {sum(map(abs, gaps)) / n:.2f} points",
        f"Judge minus reference (+ = generous)   : {sum(gaps) / n:+.2f}",
        f"Within 1 point                         : {share(sum(abs(g) <= 1 for g in gaps), n)}",
        f"Within 2 points                        : {share(sum(abs(g) <= 2 for g in gaps), n)}",
        f"Same band (weak / middle / strong)     : {share(sum(band(ai[i]) == band(ref[i]) for i in ids), n)}",
        f"  for comparison, always saying '{most_common}' : {share(bands.count(most_common), n)}",
        f"Reference weak, judge also weak        : {share(sum(band(ai[i]) == 'weak' for i in weak), len(weak))}",
        f"Reference not weak, judge said weak    : {share(sum(band(ai[i]) == 'weak' for i in not_weak), len(not_weak))}",
        "",
        "By answer type (average score)          ref judge",
    ]
    for kind in ("strong", "partial", "wrong", "trick"):
        group = [i for i in ids if types.get(i) == kind]
        if group:
            lines.append(f"  {kind:<8} ({len(group)} answers)             "
                         f"{sum(ref[i] for i in group) / len(group):5.1f} {sum(ai[i] for i in group) / len(group):5.1f}")

    rounds = min(len(results["scores"][i]) for i in ids)
    if rounds > 1:
        runs = {i: [r["score"] for r in results["scores"][i][:rounds]] for i in ids}
        lines += [
            "",
            f"Consistency over {rounds} runs",
            f"  Same score every time : {share(sum(len(set(v)) == 1 for v in runs.values()), n)}",
            f"  Same band every time  : {share(sum(len({band(s) for s in v}) == 1 for v in runs.values()), n)}",
            f"  Largest change on one answer : {max(max(v) - min(v) for v in runs.values())} points",
        ]

    lines += ["", "Biggest disagreements"]
    for i in sorted(ids, key=lambda i: abs(ai[i] - ref[i]), reverse=True)[:6]:
        lines.append(f"  {i}  ref {ref[i]:>2}  judge {ai[i]:>2}  ({types.get(i, '?')})  judge said: {results['scores'][i][0]['feedback']}")
    checked = [i for i in ids if i in mine]
    if ref is not mine:
        lines += ["", "Human check of the AI reference"]
        if not checked:
            lines.append("  Not done. Run: python evals/judge_eval.py check")
        else:
            k = len(checked)
            lines += [
                f"  Answers you scored                   : {k}",
                f"  Average gap, you vs reference        : {sum(abs(mine[i] - ref[i]) for i in checked) / k:.2f} points",
                f"  Same band, you vs reference          : {share(sum(band(mine[i]) == band(ref[i]) for i in checked), k)}",
                f"  Average gap, you vs judge            : {sum(abs(mine[i] - ai[i]) for i in checked) / k:.2f} points",
                f"  Same band, you vs judge              : {share(sum(band(mine[i]) == band(ai[i]) for i in checked), k)}",
            ]
            lines += [f"    differs: {i}  you {mine[i]}  reference {ref[i]}  judge {ai[i]}"
                      for i in checked if band(mine[i]) != band(ref[i])]
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["check", "score", "run"])
    parser.add_argument("--repeat", type=int, default=1)
    args = parser.parse_args()
    if args.command == "check":
        score_by_hand(CHECK_IDS)
    elif args.command == "score":
        score_by_hand()
    else:
        run_judge(max(1, args.repeat))
