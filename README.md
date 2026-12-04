# Anteroom — AI Mock Interview Agent

An adaptive, multi-turn mock interview agent that behaves like an actual
interviewer, not a quiz generator: it reads a job posting or role/company
pair, builds a hiring bar from it, asks voice-answered questions through a
fully animated interview-room scene, adjusts difficulty in real time based
on how you're doing, and — only at the end — tells you whether you'd have
been hired and what to study next.

Built solo, end to end — a LangGraph agent, hybrid retrieval, real
multi-user auth, and a lip-synced avatar, served from a single FastAPI
process.

![The Anteroom interview room — the interviewer speaks each question with a lip-synced avatar while you answer out loud](docs/screenshots/04-interview-room.png)

## What it's like to use

1. **Walk into the waiting room.** An animated office lobby; a secretary
   calls your name when it's your turn — no dashboard, no forms yet.
2. **Sign in.** Email + password or Google. Your interview history is
   private to you.
3. **Build the case file.** Pick a role and company, or paste a real job
   posting — Anteroom reads it and builds the hiring bar it will grade you
   against.
4. **Sit the interview.** The interviewer is on screen at a desk and
   *speaks* every question, mouth lip-synced to the audio. You answer out
   loud. It asks follow-ups, gets harder when you're doing well and eases
   off when you're not — like a real panel recalibrating. Nothing is
   scored out loud.
5. **The panel deliberates.** A short beat while the verdict is decided —
   no live scoreboard, on purpose.
6. **Get the verdict.** Whether you'd have been hired, mapped to each
   must-have from the posting, plus your weak areas and a concrete study
   plan.

Every screen, full size, is [at the bottom of this README](#the-screens).

## Why this exists

Most "AI interview practice" tools either ask a fixed list of questions
regardless of how you answer, or grade you out loud after every response —
neither is how a real interview works. Anteroom is built around two ideas
instead:

- **The interview should adapt.** A weak answer should get a follow-up
  question, not a canned "wrong, next." A candidate who's clearly not a
  fit shouldn't be dragged through 12 more questions to hit a quota; a
  strong candidate shouldn't be padded out either.
- **The verdict comes at the end, like a real interview.** No live score
  ticking up after each answer — you find out where you stand only once
  it's over, alongside a concrete study plan for what to fix.

## Highlights

- **Adaptive interviewing, not a fixed script.** After every answer, a
  3-tier difficulty ladder (`easy → medium → hard`) steps up or down based
  on the score, and question generation targets the *live* tier — so a
  shaky start gets easier follow-ups that probe for where the candidate
  actually stands, mirroring how a real interviewer recalibrates mid-panel.
  A deterministic early-exit guard ends the interview once the ladder has
  bottomed out at "easy" and the candidate is still missing must-have
  requirements — no fixed question count, no LLM call needed for that
  decision.
- **Full-bleed animated interview room**, not a chat window. The entire
  interview screen is a Rive-driven office scene (desk, character, window,
  clock) with a lip-synced interviewer avatar — mouth shapes are driven
  frame-by-frame from the TTS provider's real viseme/phoneme timeline, not
  a generic "talking" loop.
- **Voice-only answers.** Candidates speak their answers (Web Speech API);
  the app self-detects browsers whose speech backend is silently broken
  (e.g. Brave, which strips the API key that service needs) and falls back
  to a typed input automatically after a few failed attempts, instead of
  hanging forever.
- **Hybrid retrieval for grounded questions.** Pinecone dense search + a
  local Postgres-backed BM25 sparse index, fused with Reciprocal Rank
  Fusion, then reranked with a cross-encoder — because interview prep
  content leans on exact terminology (e.g. "CAP theorem") that embeddings
  alone under-weight.
- **A job posting URL is the source of truth.** Paste a JD and
  `extract_requirements_node` turns it into a structured hiring bar
  (must-haves, nice-to-haves, focus areas) that every later question and
  the final verdict are graded against — static per-role notes are only a
  fallback when no JD is given.
- **Real multi-user auth**, not a demo login: email+password or Google
  OAuth, JWT sessions, forgot/reset-password over email, and per-user
  interview history with ownership checks that return 404 (not 403) on
  another user's interview — deliberately, so a caller can't even confirm
  a `thread_id` exists.
- **Resilient by construction, not by exception handling.** The LangGraph
  run is checkpointed to Postgres (`interrupt()`/`Command(resume=...)`
  human-in-the-loop pattern), so an interview survives a server restart
  mid-conversation. TTS is best-effort — a provider outage degrades the
  app to text-only instead of breaking the interview.
- **Deployment-conscious from the start.** Static-exported frontend served
  by the same FastAPI process (same-origin, one deployable, no CORS to
  reason about), a connection pool sized for managed-Postgres idle-connection
  recycling, per-IP endpoint rate limits plus a separate sliding-window cap
  on Groq calls to control API spend independent of traffic.

## Architecture

### The interview graph

One LangGraph state machine, compiled once, checkpointed to Postgres. The
loop between `retrieve_context` and `evaluate_completeness` is the whole
interview; `route_after_evaluate` is the only thing that decides when to
break out of it.

```mermaid
flowchart TD
    START([START]) --> ER["extract_requirements<br/><sub>runs once · JD to hiring bar</sub>"]
    ER --> RC["retrieve_context<br/><sub>hybrid RAG</sub>"]
    RC --> GQ["generate_question<br/><sub>targets the live difficulty tier</sub>"]
    GQ --> AA["await_answer<br/><sub>interrupt() — graph pauses here</sub>"]
    AA -->|"Command(resume=answer)"| JA["judge_answer<br/><sub>score + step difficulty ladder</sub>"]
    JA --> EC["evaluate_completeness<br/><sub>LLM: enough signal on every must-have?</sub>"]
    EC --> RT{"route_after_evaluate"}
    RT -->|"more signal needed (and under 12 questions)"| RC
    RT -->|"confident verdict, OR ladder bottomed out and still missing must-haves, OR hard cap hit"| GR["generate_report"]
    GR --> GV["generate_verdict<br/><sub>maps strictly onto must-haves</sub>"]
    GV --> FIN([END])
    style AA fill:#0e7490,stroke:#22d3ee,color:#f9fafb
    style RT fill:#7c2d12,stroke:#fb923c,color:#f9fafb
    style GV fill:#166534,stroke:#4ade80,color:#f9fafb
```

### How the interview decides to stop

There is **no fixed question count**. Two independent mechanisms — a hard
safety rail and an actual judgment call — plus a deterministic shortcut
for an obvious miss:

```mermaid
flowchart TD
    A["answer scored"] --> B{"score vs thresholds"}
    B -->|weak| C["step ladder DOWN — hard to medium to easy"]
    B -->|strong| D["step ladder UP — easy to medium to hard"]
    C --> E{"ladder already at easy AND last N must-have answers weak?"}
    E -->|yes| Z["end now — deterministic early-exit guard, no LLM call"]
    E -->|no| F
    D --> F{"how many questions asked?"}
    F -->|"under MIN_QUESTIONS 4"| G["keep going"]
    F -->|"at hard cap 12"| Y["end now — hard cap"]
    F -->|"in between"| H{"LLM: every must-have have enough signal?"}
    H -->|no| G
    H -->|yes| X["end now — confident verdict"]
    style Z fill:#7c2d12,stroke:#fb923c,color:#f9fafb
    style X fill:#166534,stroke:#4ade80,color:#f9fafb
    style Y fill:#7c2d12,stroke:#fb923c,color:#f9fafb
```

### Hybrid retrieval (`retrieve_context`)

Dense embeddings alone under-weight exact terminology ("CAP theorem",
"2PC"), so every query runs through both indexes and a rerank:

```mermaid
flowchart LR
    Q["query"] --> D["Pinecone<br/><sub>dense vector search</sub>"]
    Q --> S["BM25 sparse search<br/><sub>over corpus_chunks in Postgres</sub>"]
    D --> RRF["Reciprocal Rank Fusion"]
    S --> RRF
    RRF --> RR["cross-encoder rerank<br/><sub>ms-marco-MiniLM-L-6-v2</sub>"]
    RR --> C["top-k context to generate_question"]
    style RRF fill:#1e3a8a,stroke:#60a5fa,color:#f9fafb
    style RR fill:#1e3a8a,stroke:#60a5fa,color:#f9fafb
```

`upsert_material()` is the *only* write path — it keeps the Pinecone
vectors and the Postgres BM25 mirror in sync; writing to Pinecone
directly desyncs them.

### One question, spoken (interrupt / resume + lip sync)

```mermaid
sequenceDiagram
    participant FE as Frontend
    participant API as FastAPI
    participant G as LangGraph
    participant TTS as TTS provider
    G->>G: generate_question
    G-->>API: interrupt() — pending question on checkpointed state
    API-->>FE: { question }
    FE->>API: POST /synthesize_speech
    API->>TTS: synthesize(question)
    TTS-->>API: audio + viseme timeline
    API-->>FE: { audioBase64, visemes }
    Note over FE: Rive ViewModel mouth number<br/>driven frame-by-frame from visemes
    FE->>API: POST /submit_answer { thread_id, answer }
    API->>G: Command(resume=answer)
    G->>G: judge_answer → evaluate_completeness → route
    G-->>API: next question · or completion
```

If the TTS provider is unconfigured or fails, `_synthesize` returns
`(None, [])` and the interview continues text-only — the graph never sees
the difference.

### Component notes

The diagrams above are the shape; these are the details behind each box.

- **State** (`app/graph/state.py`): `AnteroomState` TypedDict. Snapshot fields
  (`current_*`) get overwritten every loop iteration; ledger fields
  (`conversation_history`, `weak_areas`, `tested_requirement_tags`) use
  `Annotated[list, add]` reducers so they accumulate across the whole
  interview instead of resetting each turn.
- **Nodes** (`app/graph/nodes.py`): `extract_requirements_node` runs once
  and turns (role, company, optional pasted JD) into the structured hiring
  bar every other node steers off of. `judge_answer_node` scores the
  answer and steps `question_difficulty` along the ladder described above.
  `evaluate_completeness_node` asks the LLM whether every must-have has
  enough signal for a confident verdict; `route_after_evaluate` wraps that
  judgment in hard rails (`MIN_QUESTIONS = 4`, `MAX_QUESTIONS_HARD_CAP =
  12`) plus the deterministic early-exit guard for a clear miss.
  `generate_verdict_node` maps performance strictly onto the extracted
  must-haves and explicitly treats an untested must-have as *unverified*,
  never as passed.
- **Human-in-the-loop**: `await_answer_node` calls `interrupt()`, pausing
  the graph until the API resumes it with `Command(resume=answer)`.
- **Checkpointing**: `PostgresSaver` on a connection pool — interview state
  survives process restarts, in the same Postgres instance as user
  accounts and interview history.
- **Structured output** (`app/models/groq_client.py`): forces Groq JSON
  mode, validates against Pydantic schemas, self-corrects on a validation
  failure by retrying with the error fed back to the model. Capped by a
  sliding-window rate limiter independent of the per-IP endpoint limits.
- **RAG** (`app/rag/retriever.py`): Pinecone dense search + local BM25
  sparse search over a Postgres-mirrored corpus → Reciprocal Rank Fusion →
  cross-encoder rerank (`ms-marco-MiniLM-L-6-v2`) over the fused pool.
  Writing new prep material always goes through `upsert_material()`, the
  only path that keeps Pinecone and the Postgres BM25 mirror in sync.
- **Auth** (`app/auth/`): JWT sessions; email+password or Google OAuth;
  forgot/reset-password via a time-limited token emailed through SMTP (or
  logged to the console in dev, so the flow works without real email
  credentials). Every interview lookup checks ownership before returning
  anything.
- **TTS / lip sync** (`app/services/`): pluggable provider (ElevenLabs or
  Azure Speech), returns audio plus a viseme timeline mapped to the mouth
  shapes the frontend avatar consumes. Best-effort — returns `(None, [])`
  on missing config or failure rather than breaking the interview.
- **Frontend** (`frontend/`, Next.js App Router, static export — no Node
  server, no API routes): a Rive-driven scene for every stage — a waiting
  room with a hero-entry animation and a secretary calling your name, the
  full-bleed office interview scene with the lip-synced avatar, and a
  storytelling report screen with a "the panel is deliberating" beat
  before the verdict reveal. Background music and SFX are procedurally
  generated with the Web Audio API (no external audio assets, no
  licensing surface). The whole `out/` export is copied into `app/static/`
  and served by FastAPI's `StaticFiles`, mounted last so it never shadows
  an API route.

### One deployable unit

The static frontend and the API are the **same origin, one process** —
no separate Node server, no CORS layer, one thing to deploy and scale.
Everything durable is in a single Postgres instance; nothing touches
local disk (Render's filesystem is ephemeral).

```mermaid
flowchart TD
    subgraph P["single FastAPI process"]
      direction TB
      SF["StaticFiles mount (last)<br/><sub>Next.js static export from app/static/</sub>"]
      AR["/auth · /start_interview · /submit_answer<br/>/synthesize_speech · /get_report · /interviews"]
      RL["rate limits<br/><sub>per-IP on endpoints + sliding window on Groq calls</sub>"]
      GRAPH["LangGraph runtime<br/><sub>PostgresSaver checkpointer, pooled 1–5</sub>"]
      RL --- AR
      AR --- GRAPH
      AR -->|"unmatched paths fall through to"| SF
    end
    BROWSER[browser] -->|same origin| P
    P --> PG[("Postgres<br/><sub>users · interviews · checkpoints · BM25 corpus</sub>")]
    P --> PC[("Pinecone<br/><sub>dense vectors</sub>")]
    P --> GROQ[("Groq<br/><sub>structured JSON output</sub>")]
    P -. best-effort .-> TTSP[("TTS provider<br/><sub>ElevenLabs / Azure</sub>")]
    style P fill:#0f172a,stroke:#334155,color:#f9fafb
    style PG fill:#1e3a8a,stroke:#60a5fa,color:#f9fafb
```

## Tech stack

| Layer | Choices |
|---|---|
| Orchestration | LangGraph (state machine + `interrupt()` human-in-the-loop + Postgres checkpointing) |
| LLM | Groq (structured JSON-mode output, Pydantic-validated, self-correcting retry) |
| Retrieval | Pinecone (dense) + Postgres-backed BM25 (sparse) + RRF fusion + cross-encoder rerank |
| Auth | JWT sessions, email+password, Google OAuth, SMTP-based password reset |
| DB | Postgres via SQLAlchemy (users, interviews) + LangGraph checkpoints + BM25 corpus mirror — one instance, nothing on local disk |
| TTS / avatar | ElevenLabs or Azure Speech (pluggable) → viseme timeline → Rive `ViewModel` mouth-shape binding |
| Frontend | Next.js (App Router, static export), React, Rive (`@rive-app/react-canvas`), Web Speech API, Web Audio API |
| Deployment | Single FastAPI process serving the static frontend + API, Docker Compose for local Postgres, Render Blueprint for hosting |

## Setup

```bash
cp .env.example .env
```

Fill in `.env`:
- `GROQ_API_KEY`, `PINECONE_API_KEY` — required
- `DATABASE_URL` — your Postgres connection string
- `JWT_SECRET_KEY` — generate with `python -c "import secrets; print(secrets.token_urlsafe(32))"`
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` — optional, leave blank to
  disable Google login (email+password still works standalone)
- `SMTP_HOST` (+ `SMTP_USER`/`SMTP_PASSWORD`) — optional; leave `SMTP_HOST`
  blank and password-reset links are logged to the server console instead,
  so the flow still works in dev without real email credentials
- `TTS_PROVIDER` (`elevenlabs` or `azure`) plus that provider's key —
  optional; leave unset and the interview runs text-only, no lip sync

```bash
pip install -r requirements.txt
```

Seed the Pinecone index with starter prep material (System Design, Python
DSA, Behavioral, ML, SQL):

```bash
python -m scripts.seed_pinecone
```

Re-run this any time you edit `app/rag/seed_data.py` — upserts are
idempotent by `id`.

## Run locally

Needs a running Postgres instance matching `DATABASE_URL`. Tables (users,
interviews, LangGraph checkpoints, BM25 corpus mirror) are created
automatically on first run — no manual migration step.

```bash
uvicorn app.api.main:app --reload
```

Open `http://localhost:8000`.

If you're editing the frontend itself, see `frontend/CLAUDE.md` — the
practical loop is `npm run build` once (it copies into `app/static/` via
the `postbuild` script), then run the FastAPI backend and browse
`localhost:8000`, since the frontend's API calls are same-origin and
`npm run dev` alone won't reach a backend.

## Run with Docker

```bash
docker compose up --build
```

Starts Postgres (`db` service) and the app (`anteroom` service) together,
with a named volume for Postgres data.

## Deploying to Render

`render.yaml` defines the web service as a Blueprint, but a few things
need a human because they involve secrets or judgment calls:

**1. Pick a Postgres provider — do NOT use Render's free Postgres.** It
auto-deletes the entire database 30 days after creation. Use
[Neon](https://neon.tech) (free tier, no expiry) or Render's paid Starter
Postgres.

**2. (Optional) Get a Google OAuth client** for Google sign-in —
https://console.cloud.google.com/apis/credentials. Skip it if
email+password is enough.

**3. Push this repo to GitHub**, then in Render: New → Blueprint → connect
the repo.

**4. Fill in secrets Render can't generate itself**, in the Environment
tab: `DATABASE_URL`, `GROQ_API_KEY`, `PINECONE_API_KEY`, and optionally
`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, SMTP credentials, and a TTS
provider key. `JWT_SECRET_KEY` is generated automatically by
`render.yaml`.

**5. Set the URL-dependent variables** once you know your Render URL:
`GOOGLE_REDIRECT_URI` and `FRONTEND_URL` — and add the same redirect URI
back in the Google Cloud Console if using Google login.

**6. Seed Pinecone once, pointed at production:**
```bash
DATABASE_URL="<production connection string>" PINECONE_API_KEY="..." python -m scripts.seed_pinecone
```

**Free tier reality check:** Render's free web service spins down after 15
minutes idle (~30-60s cold start on the next request). Fine to know about
going in; the $7/mo Starter tier removes it if you want it instant for a
live demo.

## API

All endpoints except `/auth/register`, `/auth/login`, `/auth/forgot-password`,
`/auth/reset-password`, and the Google OAuth routes require
`Authorization: Bearer <token>`. Endpoints are rate-limited per client IP;
Groq calls themselves are capped separately regardless of which client is
hitting the server.

| Endpoint | Purpose |
|---|---|
| `POST /auth/register`, `POST /auth/login` | Email+password auth → `{access_token, token_type}` |
| `GET /auth/google/login` → `GET /auth/google/callback` | Google OAuth, redirects back to `FRONTEND_URL/#token=...` |
| `POST /auth/forgot-password` | Emails (or logs, in dev) a time-limited reset link |
| `POST /auth/reset-password` | Consumes the reset token, issues a new session |
| `GET /auth/me` | Current user |
| `GET /interview_options` | Role/company dropdown options for the setup screen |
| `POST /extract_job_url` | Server-side fetch + clean-text extraction of a pasted job posting URL |
| `POST /start_interview` | `{topic, difficulty, max_questions, job_description?}` → first question |
| `POST /submit_answer` | `{thread_id, answer}` → next question, or completion |
| `POST /synthesize_speech` | TTS + viseme timeline for a line of text |
| `GET /get_report?thread_id=...` | Final structured report + verdict (404 if not yours) |
| `GET /interviews` | Your own interview history |

## Loading prep material into Pinecone

Add chunks to `app/rag/seed_data.py` using
`app.rag.retriever.upsert_material()`:
```python
{"id": "sysdesign-001", "text": "...", "topic": "System Design"}
```
Then run `python -m scripts.seed_pinecone`. This writes to both Pinecone
(dense) and Postgres's `corpus_chunks` table (BM25 sparse) — always go
through `upsert_material()` rather than writing to Pinecone directly, or
the two will desync.

## Status / honest limitations

- [x] Adaptive difficulty ladder + deterministic early-exit guard (no fixed question count)
- [x] Hybrid retrieval: Pinecone dense + Postgres-backed BM25 sparse + RRF fusion + cross-encoder reranking
- [x] Real multi-user auth: email+password, Google OAuth, forgot/reset-password
- [x] Persistent `PostgresSaver` checkpointer, connection-pooled for resilience
- [x] Per-user interview history with ownership checks (`/interviews`)
- [x] Rate limiting (per-IP on endpoints, per-process on Groq calls)
- [x] Voice-only interview UI with a lip-synced Rive avatar and graceful text fallback
- [x] Deployment-ready: `/health` endpoint, error logging, `render.yaml` blueprint, no local-disk dependencies
- [ ] No automated test suite yet (Python or frontend) — correctness has
      relied on careful reading plus live manual verification during
      development, not CI
- [ ] Refresh tokens / logout-everywhere (currently a single long-lived
      access token, no revocation list)
- [ ] Seed material is a starter set (System Design, Python DSA,
      Behavioral, ML, SQL) — expand it for topics beyond those

## The screens

Full size, in the order you'd walk through them. The interview room is the
*entire* screen — no chat window, no sidebar.

**1 · Waiting room** — an animated lobby; the secretary calls your name.
![Waiting room](docs/screenshots/01-waiting-room.png)

**2 · Sign in** — email + password or Google; history stays private to you.
![Sign in](docs/screenshots/02-auth.png)

**3 · Build the case file** — pick a role and company, or paste a real job posting for Anteroom to read.
![Setup](docs/screenshots/03-setup.png)

**4 · The interview** — the interviewer speaks each question, lip-synced; you answer out loud. Nothing scored between answers.
![Interview room](docs/screenshots/04-interview-room.png)

**5 · The panel deliberates** — a short beat before the verdict, no live scoreboard.
![Deliberating](docs/screenshots/05-deliberating.png)

**6 · The verdict** — hire / no-hire against each must-have, weak areas, and a concrete study plan.
![Report](docs/screenshots/06-report.png)


## Evaluation

The answer judge and the note search were measured. Method, full tables and limits: [evals/EVALUATION.md](evals/EVALUATION.md).

| Test | Result |
|---|---|
| Judge: weak vs. not weak agreement with a reference | 35/40 (always saying "weak": 29/40) |
| Judge: same score band over 3 runs | 39/40 |
| Judge: 3 prompt-injection answers | 2/10 or lower in every run |
| Search: Hit@3, dense only vs. full pipeline | 80% vs. 75% (220 questions) |
| Search: effect of the relevance cutoff on hard questions | Hit@3 51% -> 22% |

**Findings:** dense search alone matched the full pipeline on both question sets, so the reranker's benefit is unproven here (it adds 200-300 ms per search). The relevance cutoff blocks 75% of off-topic queries but removes about half of the correct hits on hard queries.

**Limits:** the notes, questions, labels and reference scores are AI-written and were not checked by a human.
