"""
AnteroomState - the shared state object passed between every node in the
Anteroom interview-prep LangGraph.

Design rule of thumb:
    - "snapshot" fields (current_*) get overwritten every loop -> plain type
    - "ledger" fields (history, weak_areas) must accumulate -> Annotated + operator.add
"""

from typing import TypedDict, Annotated, Literal
from operator import add


class Turn(TypedDict):
    """A single structured Q&A turn, stored in conversation_history."""
    question_number: int
    question: str
    answer: str
    score: int              # 0-10 from the judge node
    feedback: str
    is_weak: bool
    topic_tag: str            # sub-topic within the broader interview topic
    requirement_tag: str      # which requirement (skill/focus area) this probed
    difficulty: str           # tier this question was asked at


class RoleRequirements(TypedDict):
    """Structured hiring bar for this role/company, extracted once at the
    start of the interview and used to steer question selection + the
    final verdict. See app/models/schemas.py:RequirementsOutput."""
    must_have_skills: list[str]
    nice_to_have_skills: list[str]
    focus_areas: list[str]
    seniority_signal: str
    notes: str


class AnteroomState(TypedDict):
    # ---- interview setup (set once at /start_interview) ----
    role: str                           # e.g. "AI / LLM Engineer"
    company: str                        # e.g. "Google", "Startup (Seed/Series A)"
    job_description: str                # optional pasted JD, "" if none given
    difficulty: Literal["easy", "medium", "hard"]

    # ---- requirements, extracted once before the question loop starts ----
    requirements: RoleRequirements
    # requirement strings (from requirements' skills/focus_areas) that have
    # already had at least one question asked about them -- a ledger, not a
    # queue, so "what's left" is computed as a set-difference in the node
    # rather than mutated in place (keeps this reducer-safe).
    tested_requirement_tags: Annotated[list[str], add]

    # Adaptive question difficulty -- separate from the candidate-requested
    # `difficulty` above, which only sets the starting point. judge_answer_node
    # steps this down after a weak answer (probing for where the candidate
    # actually stands, same as a real interviewer easing up) and back up after
    # a strong one. route_after_evaluate uses "already at the floor and still
    # struggling" as a stop signal -- see MIN_QUESTIONS/EARLY_EXIT_* in nodes.py.
    question_difficulty: Literal["easy", "medium", "hard"]

    # ---- per-turn scratch space (overwritten every loop) ----
    current_question: str
    current_answer: str
    current_score: int
    current_feedback: str
    current_topic_tag: str
    current_requirement_tag: str

    # ---- loop control ----
    question_number: int
    is_complete: bool
    # Set by evaluate_completeness_node after each answer -- whether the
    # LLM judges it has enough signal on every must-have to give a
    # confident verdict, or should keep probing. Overwritten each turn,
    # combined with the hard MIN/MAX bounds in nodes.py by the router.
    continue_interview: bool
    completeness_reasoning: str

    # ---- ledgers (accumulate across the whole interview) ----
    conversation_history: Annotated[list[Turn], add]
    weak_areas: Annotated[list[str], add]

    # ---- RAG context for the current question ----
    retrieved_context: str

    # ---- final output ----
    final_report: str
    verdict: str                        # "Strong Hire" / "Hire" / "Lean No Hire" / "No Hire"
    verdict_reasoning: str
