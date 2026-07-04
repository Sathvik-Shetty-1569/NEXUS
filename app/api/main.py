import uuid

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from langgraph.types import Command

from app.graph.builder import nexus_graph
from app.api.schemas import (
    StartInterviewRequest,
    StartInterviewResponse,
    SubmitAnswerRequest,
    SubmitAnswerResponse,
    ReportResponse,
)

app = FastAPI(title="NEXUS - AI Interview Prep Agent")


@app.post("/start_interview", response_model=StartInterviewResponse)
def start_interview(req: StartInterviewRequest):
    thread_id = str(uuid.uuid4())
    config = {"configurable": {"thread_id": thread_id}}

    initial_state = {
        "topic": req.topic,
        "difficulty": req.difficulty,
        "max_questions": req.max_questions,
        "question_number": 0,
        "is_complete": False,
        "conversation_history": [],
        "weak_areas": [],
    }

    # Runs until it hits the interrupt() inside await_answer_node
    nexus_graph.invoke(initial_state, config=config)

    interrupt_payload = _get_interrupt_payload(config)
    if interrupt_payload is None:
        raise HTTPException(500, "Graph did not pause at await_answer as expected.")

    return StartInterviewResponse(
        thread_id=thread_id,
        question_number=interrupt_payload["question_number"],
        question=interrupt_payload["question"],
    )


@app.post("/submit_answer", response_model=SubmitAnswerResponse)
def submit_answer(req: SubmitAnswerRequest):
    config = {"configurable": {"thread_id": req.thread_id}}

    # Resumes the paused graph, feeding the candidate's answer into interrupt()
    nexus_graph.invoke(Command(resume=req.answer), config=config)

    state = nexus_graph.get_state(config).values

    if state.get("is_complete"):
        return SubmitAnswerResponse(is_complete=True)

    interrupt_payload = _get_interrupt_payload(config)
    if interrupt_payload is None:
        raise HTTPException(500, "Graph did not pause at await_answer as expected.")

    last_turn = state["conversation_history"][-1] if state.get("conversation_history") else None

    return SubmitAnswerResponse(
        is_complete=False,
        question_number=interrupt_payload["question_number"],
        question=interrupt_payload["question"],
        last_score=last_turn["score"] if last_turn else None,
        last_feedback=last_turn["feedback"] if last_turn else None,
    )


@app.get("/get_report", response_model=ReportResponse)
def get_report(thread_id: str):
    config = {"configurable": {"thread_id": thread_id}}
    state = nexus_graph.get_state(config).values

    if not state:
        raise HTTPException(404, "No interview found for this thread_id.")

    return ReportResponse(
        thread_id=thread_id,
        is_complete=state.get("is_complete", False),
        report=state.get("final_report") if state.get("is_complete") else None,
    )


def _get_interrupt_payload(config: dict) -> dict | None:
    """
    Reads the pending interrupt (if any) off the checkpointed state's tasks.
    This works across langgraph versions -- unlike checking for an
    '__interrupt__' key on invoke()'s return value, which only some
    versions populate.
    """
    state = nexus_graph.get_state(config)
    for task in state.tasks:
        if task.interrupts:
            return task.interrupts[0].value
    return None


# Serves the interview console UI at "/". Mounted last so it never shadows
# the API routes above (StaticFiles only handles paths nothing else matched).
app.mount("/", StaticFiles(directory="app/static", html=True), name="static")
