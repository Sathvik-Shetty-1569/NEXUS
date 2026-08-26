from typing import Literal
from pydantic import BaseModel, Field


class StartInterviewRequest(BaseModel):
    role: str = Field(..., description="e.g. 'AI / LLM Engineer' -- see /interview_options for the dropdown list")
    company: str = Field(..., description="e.g. 'Google', 'Startup (Seed/Series A)' -- see /interview_options")
    job_description: str = Field(
        default="", description="Optional pasted JD -- overrides company/role defaults when present"
    )
    difficulty: Literal["easy", "medium", "hard"] = "medium"


class VisemeEvent(BaseModel):
    offset_ms: int
    mouth_index: int  # interview.riv's CharacterVM.mouth.indexnum value, 1-9


class StartInterviewResponse(BaseModel):
    thread_id: str
    question_number: int
    question: str
    audio_base64: str | None = None
    visemes: list[VisemeEvent] = []


class SubmitAnswerRequest(BaseModel):
    thread_id: str
    answer: str


class SubmitAnswerResponse(BaseModel):
    is_complete: bool
    question_number: int | None = None
    question: str | None = None
    last_score: int | None = None
    last_feedback: str | None = None
    audio_base64: str | None = None
    visemes: list[VisemeEvent] = []


class ReportResponse(BaseModel):
    thread_id: str
    is_complete: bool
    report: str | None = None
    verdict: str | None = None


class InterviewSummary(BaseModel):
    thread_id: str
    role: str
    company: str
    difficulty: str
    is_complete: bool
    verdict: str | None = None
    created_at: str


class ExtractJobUrlRequest(BaseModel):
    url: str


class ExtractJobUrlResponse(BaseModel):
    success: bool
    job_description: str = ""
    message: str = ""


class InterviewOptions(BaseModel):
    roles: list[str]
    companies: list[str]


class SynthesizeSpeechRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=200)


class SynthesizeSpeechResponse(BaseModel):
    audio_base64: str | None = None
    visemes: list[VisemeEvent] = []
