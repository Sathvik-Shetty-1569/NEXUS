# NEXUS — AI-Powered Interview Prep Agent

Multi-turn mock interview agent built on LangGraph, Groq (structured output),
and Pinecone (RAG). Asks questions, judges answers, tracks weak areas, and
produces a final study-plan report.

## Architecture

```
START -> retrieve_context -> generate_question -> await_answer (interrupt)
             ^                                          |
             |                                          v
             +------------------- judge_answer <--------+
                                       |
                          [loop until max_questions]
                                       |
                                       v
                               generate_report -> END
```

- **State**: `app/graph/state.py` — `NexusState` TypedDict, ledgers use
  `Annotated[list, add]` reducers so history/weak_areas accumulate.
- **Nodes**: `app/graph/nodes.py`
- **Checkpointing**: `MemorySaver`, keyed by `thread_id` — swap for
  `SqliteSaver`/`PostgresSaver` for real persistence.
- **Human-in-the-loop**: `interrupt()` in `await_answer_node` pauses the
  graph until the API resumes it with `Command(resume=answer)`.
- **Structured output**: `app/models/groq_client.py` forces Groq JSON mode
  and validates against Pydantic schemas, with a self-correcting retry.
- **RAG**: `app/rag/retriever.py` — Pinecone + sentence-transformers.

## Setup

```bash
cp .env.example .env
# fill in GROQ_API_KEY and PINECONE_API_KEY
pip install -r requirements.txt
```

## Run locally

```bash
uvicorn app.api.main:app --reload
```

## Run with Docker

```bash
docker compose up --build
```

## API

### `POST /start_interview`
```json
{"topic": "System Design", "difficulty": "medium", "max_questions": 5}
```
→ `{"thread_id": "...", "question_number": 1, "question": "..."}`

### `POST /submit_answer`
```json
{"thread_id": "...", "answer": "..."}
```
→ next question, or `{"is_complete": true}` when done.

### `GET /get_report?thread_id=...`
→ final structured report once the interview is complete.

## Loading prep material into Pinecone

Use `app.rag.retriever.upsert_material()` with chunks of the form:
```python
{"id": "sysdesign-001", "text": "...", "topic": "System Design"}
```

## Status / Next steps

- [ ] Load real prep material into Pinecone index
- [ ] Swap `MemorySaver` for persistent checkpointer before deploying
- [ ] Add auth to API endpoints
- [ ] Add rate limiting around Groq calls
