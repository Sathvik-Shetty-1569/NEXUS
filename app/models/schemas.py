from pydantic import BaseModel, Field


class RequirementsOutput(BaseModel):
    """Structured hiring-bar breakdown for a role at a company, produced once
    per interview and used to drive both question selection and the final
    verdict."""

    must_have_skills: list[str] = Field(
        ..., description="3-6 core skills/technologies this role cannot be hired without"
    )
    nice_to_have_skills: list[str] = Field(
        default_factory=list, description="2-4 skills that are a plus but not disqualifying if missing"
    )
    focus_areas: list[str] = Field(
        ..., description="3-5 broader competency areas the interview should probe, e.g. "
        "'system design tradeoffs', 'production ML debugging', 'ownership under ambiguity'"
    )
    seniority_signal: str = Field(
        ..., description="One phrase describing the expected level, e.g. 'entry-level, 0-2 yrs'"
    )
    notes: str = Field(
        default="", description="1-2 sentences on company/role-specific interview style or bar, "
        "if known; empty string if not confidently known"
    )


class QuestionOutput(BaseModel):
    question: str = Field(..., description="The interview question to ask the candidate")
    topic_tag: str = Field(..., description="Specific sub-topic this question tests, e.g. 'hashmaps', 'CAP theorem'")
    requirement_tag: str = Field(
        ..., description="Which single item from must_have_skills/nice_to_have_skills/focus_areas "
        "this question is testing (copy it verbatim)"
    )


class JudgeOutput(BaseModel):
    score: int = Field(..., ge=0, le=10, description="Score out of 10 for the candidate's answer")
    feedback: str = Field(..., description="2-3 sentences of specific, actionable feedback")
    is_weak: bool = Field(..., description="True if score <= 5, indicating a weak area")


class CompletenessOutput(BaseModel):
    """Decision made after every answer: does the interview have enough
    signal on the required skills to give a confident verdict, or does it
    need to keep going. This is what makes interview length adaptive
    instead of a fixed question count."""

    is_sufficient: bool = Field(
        ..., description="True if every must-have skill has been tested with a clear-enough "
        "answer to judge it, and there's no remaining ambiguity worth probing further. "
        "False if any must-have is untested, or an answer was too shallow/inconsistent to trust."
    )
    reasoning: str = Field(
        ..., description="1-2 sentences on what's still missing (if continuing) or why coverage "
        "is now sufficient (if stopping)"
    )


class ReportOutput(BaseModel):
    summary: str = Field(..., description="Overall 3-4 sentence performance summary")
    strengths: list[str] = Field(..., description="List of topics/skills the candidate did well on")
    weak_areas: list[str] = Field(..., description="List of topics that need more practice")
    study_plan: list[str] = Field(..., description="3-5 concrete, actionable next steps for the candidate")


class VerdictOutput(BaseModel):
    """Final hiring-style assessment: does this candidate, on this
    performance, clear the bar for this role at this company."""

    verdict: str = Field(
        ..., description="One of: 'Strong Hire', 'Hire', 'Lean No Hire', 'No Hire'"
    )
    confidence: str = Field(
        ..., description="One of: 'Low', 'Medium', 'High' -- how much signal this interview "
        "actually gathered (few questions / thin coverage = Low)"
    )
    reasoning: str = Field(
        ..., description="3-5 sentences explaining the verdict directly in terms of requirement "
        "coverage: which must-haves were demonstrated, which were missed or untested"
    )
    covered_must_haves: list[str] = Field(
        default_factory=list, description="Must-have skills that were tested and passed (score >= 6)"
    )
    missed_must_haves: list[str] = Field(
        default_factory=list, description="Must-have skills that were tested and failed (score < 6), "
        "or never tested at all -- these are the real gap"
    )
    next_steps: list[str] = Field(
        ..., description="2-4 concrete actions to close the gap to a 'Hire' bar for this specific "
        "role/company, most urgent first"
    )
