export type Difficulty = "easy" | "medium" | "hard";

export interface VisemeEvent {
  offset_ms: number;
  /** interview.riv's CharacterVM.mouth.indexnum value, already clamped 1-9
   *  by the backend regardless of which TTS provider produced it. */
  mouth_index: number;
}

export interface StartInterviewResponse {
  thread_id: string;
  question_number: number;
  question: string;
  audio_base64: string | null;
  visemes: VisemeEvent[];
}

export interface SubmitAnswerResponse {
  is_complete: boolean;
  question_number?: number;
  question?: string;
  last_score?: number;
  last_feedback?: string;
  audio_base64: string | null;
  visemes: VisemeEvent[];
}

export interface ReportResponse {
  thread_id: string;
  is_complete: boolean;
  report: string | null;
  verdict: string | null;
}

export interface InterviewSummary {
  thread_id: string;
  role: string;
  company: string;
  difficulty: Difficulty;
  is_complete: boolean;
  verdict: string | null;
  created_at: string;
}

export interface InterviewOptions {
  roles: string[];
  companies: string[];
}

/** "male" -> 1, "female" -> 0 in the waiting room's HeroEntry number input. */
export type Gender = "male" | "female";

export interface Me {
  id: string;
  email: string;
  name: string | null;
  gender: Gender | null;
}

export interface ParsedReport {
  summary: string;
  strengths: string[];
  weakAreas: string[];
  studyPlan: string[];
}

/** Drives the Rive avatar's state machine input alongside the interview flow. */
export type AvatarState = "idle" | "listening" | "thinking" | "happy" | "concerned";

/** Collected in the waiting-room signup flow before choosing Google or email. */
export interface SignupDetails {
  name: string;
  gender: Gender;
}
