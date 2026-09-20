# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Anteroom: a multi-turn mock interview agent. FastAPI backend (LangGraph state
machine + Groq structured output + Pinecone/BM25 hybrid RAG) with a Next.js
frontend that's statically exported and served by the same FastAPI process
(same-origin, single deployable). Real multi-user auth (email+password or
Google OAuth), Postgres-backed for everything durable.

## Commands

### Backend
```bash
cp .env.example .env          # fill in GROQ_API_KEY, PINECONE_API_KEY, DATABASE_URL, JWT_SECRET_KEY
pip install -r requirements.txt
uvicorn app.api.main:app --reload      # needs Postgres running, matching DATABASE_URL
python -m scripts.seed_pinecone        # seed/re-seed Pinecone + corpus_chunks; idempotent by id
```
Tables (`users`, `interviews`, `corpus_chunks`, LangGraph checkpoints) are created automatically on first run — no migration step.

No Python test suite or lint config exists in this repo currently.

### Frontend
```bash
cd frontend
npm install
npm run dev        # localhost:3000 — API calls are same-origin fetches to "", so this alone gets fetch failures unless the FastAPI backend also serves this origin
npm run build       # static export to frontend/out/, mirrored into ../app/static via the postbuild robocopy script
npm run lint
```
Practical way to iterate on the full stack locally: `npm run build` once, then run the FastAPI backend and browse `http://localhost:8000` (it serves the built frontend from `app/static`).

### Docker
```bash
docker compose up --build     # Postgres (`db`) + app (`anteroom`), named volume for pg data
```

### Deploying
`render.yaml` is a Render Blueprint. It deliberately does **not** provision Render's free Postgres (auto-deletes after 30 days) — bring your own (Neon recommended) and paste `DATABASE_URL` into the Render dashboard manually. See README.md's "Deploying to Render" section for the full secrets checklist.

## Architecture

### Interview graph (`app/graph/`)
LangGraph state machine, compiled once at import time (`app/graph/builder.py` → `anteroom_graph`), checkpointed to Postgres via `PostgresSaver` on a connection pool (min 1 / max 5 — sized for managed-Postgres idle-connection recycling, not raw throughput).

```
START -> extract_requirements (once)
           -> retrieve_context -> generate_question -> await_answer (interrupt)
                -> judge_answer -> evaluate_completeness
                -> [route: back to retrieve_context, OR generate_report]
           -> generate_report -> generate_verdict -> END
```
- `extract_requirements_node` runs once: turns (role, company, optional pasted JD) into a structured hiring bar (`RoleRequirements` — must-haves, nice-to-haves, focus areas) that every later node steers off of. A pasted JD is authoritative; `app/interview/role_requirements.py` static notes are secondary grounding only.
- The interview length is **adaptive**, not a fixed question count: `evaluate_completeness_node` asks the LLM after every answer whether every must-have has enough signal for a confident verdict. `route_after_evaluate` (`app/graph/nodes.py`) wraps that LLM judgment in hard rails — `MIN_QUESTIONS = 4`, `MAX_QUESTIONS_HARD_CAP = 12` — plus a deterministic early-exit guard for a clear miss: `judge_answer_node` steps `state["question_difficulty"]` up/down a 3-tier ladder (`DIFFICULTY_LADDER`) based on each score relative to `WEAK_SCORE_THRESHOLD`/`STRONG_SCORE_THRESHOLD`, and if the ladder has already bottomed out at `"easy"` and the last `EARLY_EXIT_STREAK` must-have-tagged answers are still weak, `route_after_evaluate` ends the interview even before `MIN_QUESTIONS` — mirrors a real interviewer easing off difficulty to find the floor rather than grinding out a fixed count.
- `await_answer_node` is the human-in-the-loop pause: `interrupt()` stops the graph until the API resumes it with `Command(resume=answer)`. `app/api/main.py::_get_interrupt_payload` reads the pending interrupt off checkpointed state's tasks (works across langgraph versions, unlike relying on `invoke()`'s return value).
- `generate_verdict_node` maps performance strictly onto the extracted must-haves ("Strong Hire"/"Hire"/"Lean No Hire"/"No Hire") and explicitly treats untested must-haves as *unverified*, not passed.
- State shape: `app/graph/state.py::AnteroomState`. Rule of thumb baked into the fields: snapshot fields (`current_*`) get overwritten every loop iteration; ledger fields (`conversation_history`, `weak_areas`, `tested_requirement_tags`) use `Annotated[list, add]` reducers so they accumulate across the whole interview instead of resetting.
- Structured LLM calls go through `app/models/groq_client.py` (forces Groq JSON mode, validates against the Pydantic schemas in `app/models/schemas.py`, self-correcting retry on validation failure) and are capped by `app/models/rate_limiter.py` (sliding window, `GROQ_RATE_LIMIT_CALLS`/`GROQ_RATE_LIMIT_PERIOD_SECONDS`) independent of the per-IP endpoint rate limits.

### RAG (`app/rag/`)
Hybrid retrieval in `retriever.py::retrieve_context`: Pinecone dense search + local BM25 sparse search (over `corpus_chunks` in Postgres, mirrored via `app/rag/corpus_store.py`) → Reciprocal Rank Fusion → cross-encoder rerank (`cross-encoder/ms-marco-MiniLM-L-6-v2`) over the fused pool. Rationale for the extra machinery: interview-prep chunks lean on exact terminology (e.g. "CAP theorem") that dense embeddings alone under-weight.

Writing new prep material must go through `upsert_material()` — it's the only path that keeps Pinecone (dense) and the Postgres BM25 mirror in sync; writing to Pinecone directly will desync them. New material goes in `app/rag/seed_data.py`, loaded via `python -m scripts.seed_pinecone` (idempotent by `id`).

Embedder/reranker models are lazy-loaded singletons (`get_embedder`/`get_reranker`) but explicitly warmed at FastAPI startup (`app/api/main.py::warm_up_models`) so the first real request after a deploy isn't the one eating the 10-30s model-load cost.

### Auth (`app/auth/`)
JWT sessions (`app/auth/security.py`, `dependencies.py`). Register/login with email+password or Google OAuth (`/auth/google/login` → `/auth/google/callback`, redirects back to `FRONTEND_URL/#token=...` for the frontend JS to pick up). Every interview endpoint requires `Authorization: Bearer <token>` and every lookup goes through `app/api/main.py::_get_owned_interview`, which returns 404 (not 403) on an interview that exists but belongs to another user — this is deliberate, to avoid confirming a `thread_id`'s existence to a caller who doesn't own it.

### DB (`app/db/`)
SQLAlchemy models for `users` and `interviews` (`app/db/models.py`), same Postgres instance as the LangGraph checkpointer and the BM25 corpus mirror — everything durable lives in one database, nothing relies on local disk (relevant because Render's filesystem is ephemeral).

### TTS / lip sync (`app/services/`)
`tts.py` synthesizes question audio + a viseme timeline for the frontend avatar; provider is picked by `TTS_PROVIDER` (`elevenlabs` or `azure`). Best-effort by design: `app/api/main.py::_synthesize` returns `(None, [])` on missing config or failure rather than breaking the interview flow, so the app degrades to text-only. `mouth_shapes.py` maps phonemes/visemes to the mouth-shape indices the frontend's `LipSyncAvatar`/`RiveAvatar` consume.

### Frontend (`frontend/`)
Next.js App Router, but `output: "export"` (see `frontend/next.config.ts`) — static HTML/JS only, no Node server, no API routes, no `next/image` optimizer. It's built and copied into `app/static/` (either by the root `Dockerfile`'s build stage, or locally via the `postbuild` robocopy script in `frontend/package.json`) and served by FastAPI's `StaticFiles` mount, which is deliberately mounted **last** in `app/api/main.py` so it never shadows API routes.

- `src/app/page.tsx` — screen state machine: waiting room (Rive scene, `WaitingRoomScene.tsx`) → signup/login → hero-entry pop-in → setup → interview → report. Interview and report render full-bleed (outside the `.console`/`Topbar` ledger chrome the auth/setup screens still use), same reasoning as the waiting room.
- `src/lib/api.ts` — typed fetch wrapper for every FastAPI endpoint; calls are same-origin (`""`), which is why `npm run dev` alone can't hit a backend unless one is also serving that origin or CORS is added.
- `src/components/LipSyncAvatar.tsx` — the interview screen's avatar, the `office` artboard from `public/interview.riv` (a full scene: desk, window, character), `Fit.Cover` so it fills the viewport. Mouth-sync writes directly to a Rive ViewModel number (`viewModel("indexnum").viewModel("mouth").number("indexnum")`, 1-9 — see `lib/visemeMap.ts`) driven by `audioBase64`/`visemes` from the backend TTS step, not a classic state-machine input. `src/components/RiveAvatar.tsx` is orphaned dead code from an earlier design (references a `nexus_interview.riv` that doesn't exist in `public/`) — not imported anywhere, don't extend it.
- `src/lib/useVoiceAnswer.ts` — wraps the Web Speech API (`SpeechRecognition`) for voice answers in `InterviewScreen.tsx`. Falls back to a typed `<input>` for browsers without the API at all, and *also* self-detects browsers that have the constructor but can't actually reach the speech backend (Brave and some other Chromium forks strip the Google API key that service needs, so every attempt fails instantly with a `"network"` error) — after `NETWORK_ERROR_LIMIT` consecutive failures it gives up and switches to the same typed fallback, rather than retrying forever. Its initial `status` must NOT be computed from a `window`-checking lazy `useState` initializer — this is a static export, so SSR sees no `window` while the client's first render already does, causing a hydration mismatch that remounts the component (and kills an in-progress recognition session); the real feature check has to happen post-mount inside an effect.
- No per-answer score/feedback is shown during the interview (`InterviewScreen.tsx` deliberately ignores `SubmitAnswerResponse.last_score`/`.last_feedback`) — real interviews don't grade out loud. `ReportScreen.tsx` reveals everything at the end, behind a brief timed "the panel is deliberating" beat before the verdict headline.
- The frontend's own `CLAUDE.md`/`AGENTS.md` note that its Next.js version has training-data-breaking changes — check `frontend/node_modules/next/dist/docs/` before writing Next-specific code there. That `AGENTS.md` block is regenerated by `next dev`; don't fight it.

## Notes for future changes

- `job_description` pasted by the candidate is treated as the authoritative source of truth over the static per-role/company notes in `app/interview/role_requirements.py` — preserve that precedence if touching `extract_requirements_node`.
- The MIN/MAX question bounds and the LLM-driven completeness check are intentionally separate concerns (hard safety rail vs. actual judgment call) — don't collapse them into a single fixed count.
- `nexus/` at the repo root is a local, gitignored Python venv — not part of the `app/` package.
