import logging
import os
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, Depends
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse
from langgraph.types import Command
from fastapi.exceptions import RequestValidationError
from groq import RateLimitError as GroqAPIRateLimitError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.graph.builder import anteroom_graph
from app.auth.dependencies import get_current_user
from app.auth.routes import router as auth_router
from app.api.limits import limiter
from app.db.database import get_db, Base, engine
from app.db.models import User, Interview
from app.models.rate_limiter import GroqRateLimitError
from app.api.schemas import (
    StartInterviewRequest,
    StartInterviewResponse,
    SubmitAnswerRequest,
    SubmitAnswerResponse,
    ReportResponse,
    InterviewSummary,
    InterviewOptions,
    ExtractJobUrlRequest,
    ExtractJobUrlResponse,
    VisemeEvent,
    SynthesizeSpeechRequest,
    SynthesizeSpeechResponse,
)
from app.interview.role_requirements import ROLE_OPTIONS, COMPANY_OPTIONS
from app.services.job_fetcher import fetch_job_posting
from app.services.tts import synthesize_question_audio

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("anteroom")

# Creates the users/interviews tables if they don't exist yet. Idempotent --
# safe to run on every startup.
Base.metadata.create_all(bind=engine)

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Loads the embedding + reranker models into memory once, at server
    startup, instead of on whichever user's request happens to hit them
    first. Without this, the very first start_interview call after a
    (re)deploy eats the full model-load time (can be 10-30+ seconds) --
    every request after that is fast because the models stay cached in
    memory, but nobody wants to be the unlucky first click.

    (Replaces the old @app.on_event("startup") hook, deprecated in current
    Starlette.)
    """
    from app.rag.retriever import get_embedder, get_reranker

    logger.info("Warming up embedding + reranker models...")
    get_embedder()
    get_reranker()
    logger.info("Models loaded, ready to serve requests.")

    # $PORT is set by Render (and similar PaaS) -- when it's absent, this is
    # a local run (docker-compose or bare uvicorn) where "localhost" is the
    # correct, clickable address. On Render, the real URL is the one shown
    # in its dashboard, not localhost, so skip the hint there.
    if not os.getenv("PORT"):
        local_port = os.getenv("UVICORN_PORT", "8000")
        logger.info("=" * 60)
        logger.info("Anteroom is ready -- open this in your browser:")
        logger.info(f"  http://localhost:{local_port}")
        logger.info("=" * 60)

    yield


app = FastAPI(title="Anteroom - AI Interview Prep Agent", lifespan=lifespan)
app.include_router(auth_router)


@app.exception_handler(Exception)
def unhandled_exception_handler(request: Request, exc: Exception):
    """Log the real error server-side; never leak internals to the client."""
    logger.exception(f"Unhandled error on {request.method} {request.url.path}")
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})


@app.get("/health")
def health(db: Session = Depends(get_db)):
    """Liveness/readiness check for the deployment platform. Verifies the
    app can actually reach Postgres, not just that the process is up."""
    try:
        db.execute(text("SELECT 1"))
        return {"status": "ok"}
    except Exception:
        logger.exception("Health check DB probe failed")
        return JSONResponse(status_code=503, content={"status": "db_unreachable"})


# --- Rate limiting (per client IP) ---
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)


@app.exception_handler(GroqRateLimitError)
def groq_rate_limit_handler(request: Request, exc: GroqRateLimitError):
    from fastapi.responses import JSONResponse

    return JSONResponse(status_code=429, content={"detail": str(exc)})


@app.exception_handler(GroqAPIRateLimitError)
def groq_api_rate_limit_handler(request: Request, exc: GroqAPIRateLimitError):
    """Groq's own quota, as opposed to the local call budget above."""
    logger.warning(f"Groq rate limit on {request.url.path}")
    return JSONResponse(
        status_code=429,
        content={"detail": "The AI service is busy. Wait a minute and try again."},
    )


@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, exc: RequestValidationError):
    """The frontend shows `detail` as text, so send one readable sentence."""
    first = exc.errors()[0]
    field = first["loc"][-1]
    return JSONResponse(status_code=422, content={"detail": f"{field}: {first['msg']}"})


def _get_owned_interview(thread_id: str, current_user: User, db: Session) -> Interview:
    """Looks up an interview by thread_id and verifies it belongs to the
    requesting user. Returns 404 (not 403) on mismatch so we don't confirm
    to a caller that a given thread_id exists at all."""
    interview = db.query(Interview).filter(Interview.thread_id == thread_id).first()
    if interview is None or interview.user_id != current_user.id:
        raise HTTPException(404, "No interview found for this thread_id.")
    return interview


@app.get("/interview_options", response_model=InterviewOptions)
def interview_options():
    """Backs the role/company dropdowns on the setup screen."""
    return InterviewOptions(roles=ROLE_OPTIONS, companies=COMPANY_OPTIONS)


@app.post("/extract_job_url", response_model=ExtractJobUrlResponse)
@limiter.limit("10/minute")
def extract_job_url(
    request: Request,
    req: ExtractJobUrlRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Fetches a candidate-supplied job posting URL and returns clean extracted
    text for them to review/edit before it's used as the authoritative
    job_description in /start_interview. Requires auth + rate-limited since
    this makes an outbound server-side fetch on the caller's behalf.
    """
    result = fetch_job_posting(req.url)
    return ExtractJobUrlResponse(
        success=result.success,
        job_description=result.text,
        message=result.message,
    )


@app.post("/start_interview", response_model=StartInterviewResponse)
@limiter.limit("10/minute")
def start_interview(
    request: Request,
    req: StartInterviewRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    thread_id = str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}

    initial_state = {
        "role": req.role,
        "company": req.company,
        "job_description": req.job_description,
        "difficulty": req.difficulty,
        "question_number": 0,
        "is_complete": False,
        "conversation_history": [],
        "weak_areas": [],
        "tested_requirement_tags": [],
    }

    # Runs until it hits the interrupt() inside await_answer_node -- this
    # single invoke() also executes extract_requirements_node first, so the
    # first question is already targeted at a specific must-have skill.
    anteroom_graph.invoke(initial_state, config=config)

    interrupt_payload = _get_interrupt_payload(config)
    if interrupt_payload is None:
        raise HTTPException(500, "Graph did not pause at await_answer as expected.")

    db.add(
        Interview(
            user_id=current_user.id,
            thread_id=thread_id,
            role=req.role,
            company=req.company,
            difficulty=req.difficulty,
            is_complete=False,
        )
    )
    db.commit()
    logger.info(
        f"Interview started: user={current_user.email} role={req.role} "
        f"company={req.company} thread={thread_id}"
    )

    audio_base64, visemes = _synthesize(interrupt_payload["question"])

    return StartInterviewResponse(
        thread_id=thread_id,
        question_number=interrupt_payload["question_number"],
        question=interrupt_payload["question"],
        audio_base64=audio_base64,
        visemes=visemes,
    )


@app.post("/submit_answer", response_model=SubmitAnswerResponse)
@limiter.limit("20/minute")
def submit_answer(
    request: Request,
    req: SubmitAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = _get_owned_interview(req.thread_id, current_user, db)
    config = {"configurable": {"thread_id": req.thread_id}}

    # Resumes the paused graph, feeding the candidate's answer into interrupt()
    anteroom_graph.invoke(Command(resume=req.answer), config=config)

    state = anteroom_graph.get_state(config).values

    if state.get("is_complete"):
        interview.is_complete = True
        interview.verdict = state.get("verdict")
        db.commit()
        logger.info(
            f"Interview completed: user={current_user.email} thread={req.thread_id} "
            f"verdict={state.get('verdict')}"
        )
        return SubmitAnswerResponse(is_complete=True)

    interrupt_payload = _get_interrupt_payload(config)
    if interrupt_payload is None:
        raise HTTPException(500, "Graph did not pause at await_answer as expected.")

    audio_base64, visemes = _synthesize(interrupt_payload["question"])

    return SubmitAnswerResponse(
        is_complete=False,
        question_number=interrupt_payload["question_number"],
        question=interrupt_payload["question"],
        audio_base64=audio_base64,
        visemes=visemes,
    )


@app.get("/get_report", response_model=ReportResponse)
@limiter.limit("30/minute")
def get_report(
    request: Request,
    thread_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _get_owned_interview(thread_id, current_user, db)  # ownership check
    config = {"configurable": {"thread_id": thread_id}}
    state = anteroom_graph.get_state(config).values

    if not state:
        raise HTTPException(404, "No interview found for this thread_id.")

    return ReportResponse(
        thread_id=thread_id,
        is_complete=state.get("is_complete", False),
        report=state.get("final_report") if state.get("is_complete") else None,
        verdict=state.get("verdict") if state.get("is_complete") else None,
    )


@app.post("/synthesize_speech", response_model=SynthesizeSpeechResponse)
@limiter.limit("30/minute")
def synthesize_speech(
    request: Request,
    req: SynthesizeSpeechRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Ad-hoc TTS for short interviewer remarks that don't come from the graph
    itself -- the between-question acknowledgement lines and the closing
    line InterviewScreen speaks before handing off to the report screen
    (see frontend/src/components/InterviewScreen.tsx). Reuses the exact
    same best-effort synthesis path as questions (_synthesize) so these
    lines lip-sync identically; text is capped short (see
    SynthesizeSpeechRequest) since this is only ever a small fixed phrase,
    never free-form content.
    """
    audio_base64, visemes = _synthesize(req.text)
    return SynthesizeSpeechResponse(audio_base64=audio_base64, visemes=visemes)


@app.get("/interviews", response_model=list[InterviewSummary])
def list_interviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Per-user interview history -- what makes multi-user actually useful."""
    interviews = (
        db.query(Interview)
        .filter(Interview.user_id == current_user.id)
        .order_by(Interview.created_at.desc())
        .all()
    )
    return [
        InterviewSummary(
            thread_id=i.thread_id,
            role=i.role,
            company=i.company,
            difficulty=i.difficulty,
            is_complete=i.is_complete,
            verdict=i.verdict,
            created_at=i.created_at.isoformat(),
        )
        for i in interviews
    ]


def _synthesize(text: str) -> tuple[str | None, list[VisemeEvent]]:
    """Best-effort TTS for a question -- returns (None, []) if voice isn't
    configured or synthesis fails, so callers stay text-only rather than
    breaking the interview flow (see app/services/tts.py)."""
    tts_result = synthesize_question_audio(text)
    if tts_result is None:
        return None, []
    return tts_result.audio_base64, [
        VisemeEvent(offset_ms=v.offset_ms, mouth_index=v.mouth_index) for v in tts_result.visemes
    ]


def _get_interrupt_payload(config: dict) -> dict | None:
    """
    Reads the pending interrupt (if any) off the checkpointed state's tasks.
    This works across langgraph versions -- unlike checking for an
    '__interrupt__' key on invoke()'s return value, which only some
    versions populate.
    """
    state = anteroom_graph.get_state(config)
    for task in state.tasks:
        if task.interrupts:
            return task.interrupts[0].value
    return None


# Serves the interview console UI at "/". Mounted last so it never shadows
# the API routes above (StaticFiles only handles paths nothing else matched).
app.mount("/", StaticFiles(directory="app/static", html=True), name="static")
