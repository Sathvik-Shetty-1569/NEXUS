import type {
  Difficulty,
  InterviewOptions,
  InterviewSummary,
  Me,
  ReportResponse,
  StartInterviewResponse,
  SubmitAnswerResponse,
} from "./types";

// Same-origin: this static export is served by the FastAPI app itself
// (app.mount("/", StaticFiles(...))), exactly like app/static/index.html
// was before. If you ever split the frontend onto its own domain (e.g.
// Vercel), set NEXT_PUBLIC_API_BASE at build time and swap this for
// `process.env.NEXT_PUBLIC_API_BASE ?? ""`.
const API = "";

const TOKEN_KEY = "nexusToken";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

class ApiError extends Error {}

async function parseErrorDetail(res: Response): Promise<string> {
  try {
    const data = await res.json();
    return data.detail || `Server returned ${res.status}`;
  } catch {
    return `Server returned ${res.status}`;
  }
}

export async function login(email: string, password: string): Promise<{ access_token: string }> {
  const res = await fetch(API + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function register(email: string, password: string): Promise<{ access_token: string }> {
  const res = await fetch(API + "/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export function googleLoginUrl(): string {
  return API + "/auth/google/login";
}

export async function getMe(): Promise<Me> {
  const res = await fetch(API + "/auth/me", { headers: authHeaders() });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function getInterviewOptions(): Promise<InterviewOptions> {
  const res = await fetch(API + "/interview_options");
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function extractJobUrl(url: string): Promise<{ success: boolean; job_description: string; message: string }> {
  const res = await fetch(API + "/extract_job_url", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function startInterview(
  role: string,
  company: string,
  jobDescription: string,
  difficulty: Difficulty,
  max_questions: number
): Promise<StartInterviewResponse> {
  const res = await fetch(API + "/start_interview", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      role,
      company,
      job_description: jobDescription,
      difficulty,
      max_questions,
    }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function submitAnswer(thread_id: string, answer: string): Promise<SubmitAnswerResponse> {
  const res = await fetch(API + "/submit_answer", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ thread_id, answer }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function getReport(thread_id: string): Promise<ReportResponse> {
  const res = await fetch(API + "/get_report?thread_id=" + encodeURIComponent(thread_id), {
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function listInterviews(): Promise<InterviewSummary[]> {
  const res = await fetch(API + "/interviews", { headers: authHeaders() });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}
