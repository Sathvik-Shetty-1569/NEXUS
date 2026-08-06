export type Difficulty = "easy" | "medium" | "hard";

export interface StartInterviewResponse {
  thread_id: string;
  question_number: number;
  question: string;
}

export interface SubmitAnswerResponse {
  is_complete: boolean;
  question_number?: number;
  question?: string;
  last_score?: number;
  last_feedback?: string;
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

export interface Me {
  id: string;
  email: string;
}

export interface ParsedReport {
  summary: string;
  strengths: string[];
  weakAreas: string[];
  studyPlan: string[];
}

/** Drives the Rive avatar's state machine input alongside the interview flow. */
export type AvatarState = "idle" | "listening" | "thinking" | "happy" | "concerned";
