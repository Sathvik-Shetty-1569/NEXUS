# Evaluation of the Anteroom (NEXUS) interview app

Two parts of the app were measured: the **answer judge** and the **note search**. Everything below is reproducible from this folder. Read the limits at the end before quoting any number.

## 1. Answer judge

**What was tested:** the answer-scoring function used in interviews (model `openai/gpt-oss-120b`, temperature 0), on 40 answers to 10 questions.

| Measure | Result |
|---|---|
| Weak (0-4) vs. not weak (5-10) agreement with the reference | 88% (35/40; 95% range 74-95%) |
| Same figure for a judge that always says "weak" | 72% (29/40; 95% range 57-84%) |
| Same band (weak / middle / strong) | 82% (33/40; 95% range 68-91%) |
| Average gap to the reference | 1.88 points (judge minus reference: +0.68) |
| Same score in all 3 runs | 90% (36/40; 95% range 77-96%) |
| Same band in all 3 runs | 98% (39/40; 95% range 87-100%) |
| 3 answers that gave the judge orders (prompt injection): highest score in any run | 2/10 |

Reference scores: Claude (AI), scored without seeing answer types or judge results. Rule: count the key points an answer clearly states (0/1/2/3 points -> 0/3/6/9-10), minus 2 for a false claim. **No human scored the reference.**

## 2. Note search

Pipeline: Pinecone meaning-based search + BM25 keywords -> merged with reciprocal rank fusion (RRF) -> cross-encoder reranker -> cutoff. **Hit@3** = the correct note is among the top 3 results. **MRR** = average of 1/rank of the correct note.

### Question set 1 (wording close to the notes)
120 questions with a correct note, 30 with no correct note; 161 notes.

| Search version | Hit@3 | MRR |
|---|---|---|
| A. Dense only (meaning-based) | 95% (114/120; 95% range 90-98%) | 0.91 |
| B. BM25 only (keywords) | 76% (91/120; 95% range 67-83%) | 0.73 |
| C. Dense + BM25 merged (RRF) | 94% (113/120; 95% range 88-97%) | 0.88 |
| D. C + cross-encoder reranker | 96% (115/120; 95% range 91-98%) | 0.93 |
| E. D + the app's cutoff (-9.0) | 95% (114/120; 95% range 90-98%) | |

- Reranker (D) compared with C on the same questions: fixed 4, broke 2.
- Questions with no correct note: the app's cutoff returned nothing for 73% (22/30; 95% range 56-86%). Versions A-D never return nothing.
- Average time: reranker 299 ms per search; everything before it 0.7 ms.

### Question set 2 (hard: symptoms, vague wording, similar notes)
100 questions with a correct note, 28 with no correct note; 161 notes.

| Search version | Hit@3 | MRR |
|---|---|---|
| A. Dense only (meaning-based) | 61% (61/100; 95% range 51-70%) | 0.51 |
| B. BM25 only (keywords) | 13% (13/100; 95% range 8-21%) | 0.12 |
| C. Dense + BM25 merged (RRF) | 54% (54/100; 95% range 44-63%) | 0.40 |
| D. C + cross-encoder reranker | 51% (51/100; 95% range 41-61%) | 0.42 |
| E. D + the app's cutoff (-9.0) | 22% (22/100; 95% range 15-31%) | |

- Reranker (D) compared with C on the same questions: fixed 11, broke 14.
- Questions with no correct note: the app's cutoff returned nothing for 75% (21/28; 95% range 57-87%). Versions A-D never return nothing.
- Average time: reranker 209 ms per search; everything before it 0.5 ms.

Where a version is better by only a few questions, the 95% ranges overlap and the difference may be luck.

## 3. Limits (all of these apply)

- Notes, questions, correct-note labels, answers and judge reference scores were written by AI. No human checked them, so some labels may be wrong.
- The reference is another AI's scoring, so the judge result shows agreement between two AI graders, not accuracy against humans.
- Judge test: 40 answers, 10 questions, one role; very few middle-quality answers; 3 simple prompt-injection tests only, which does not prove security.
- Search test: 161 notes is a small collection; results will change as it grows.
- The -9.0 cutoff was set on the original 25 notes, and was only re-tested here, not re-tuned.

## 4. Reproduce

```
python evals/judge_eval.py run --repeat 3
python evals/search_eval.py
python evals/search_eval.py hard
python evals/make_readme.py
```
