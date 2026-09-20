import type {
  Difficulty,
  Gender,
  InterviewOptions,
  InterviewSummary,
  Me,
  ReportResponse,
  StartInterviewResponse,
  SubmitAnswerResponse,
  VisemeEvent,
} from "./types";

// Same-origin: this static export is served by the FastAPI app itself
// (app.mount("/", StaticFiles(...))), exactly like app/static/index.html
// was before. If you ever split the frontend onto its own domain (e.g.
// Vercel), set NEXT_PUBLIC_API_BASE at build time and swap this for
// `process.env.NEXT_PUBLIC_API_BASE ?? ""`.
const API = "";

const TOKEN_KEY = "anteroomToken";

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

export async function register(
  email: string,
  password: string,
  name: string,
  gender: Gender
): Promise<{ access_token: string }> {
  const res = await fetch(API + "/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, name, gender }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

/**
 * `intent` tells the backend whether this is a fresh signup or a returning
 * login -- it controls which branch of /auth/google/callback runs. name/
 * gender are only meaningful for "signup": they ride through Google's
 * `state` param and get attached to the new user the moment the callback
 * runs. Omit both for "login".
 */
export function googleLoginUrl(intent: "login" | "signup", name?: string, gender?: Gender): string {
  const params = new URLSearchParams();
  params.set("intent", intent);
  if (name) params.set("name", name);
  if (gender) params.set("gender", gender);
  return API + "/auth/google/login?" + params.toString();
}

export async function forgotPassword(email: string): Promise<{ message: string }> {
  const res = await fetch(API + "/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function resetPassword(token: string, newPassword: string): Promise<{ access_token: string }> {
  const res = await fetch(API + "/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, new_password: newPassword }),
  });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function getMe(): Promise<Me> {
  const res = await fetch(API + "/auth/me", { headers: authHeaders() });
  if (!res.ok) throw new ApiError(await parseErrorDetail(res));
  return res.json();
}

export async function updateMe(fields: { name?: string; gender?: Gender }): Promise<Me> {
  const res = await fetch(API + "/auth/me", {
    method: "PATCH",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(fields),
  });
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
  difficulty: Difficulty
): Promise<StartInterviewResponse> {
  const res = await fetch(API + "/start_interview", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      role,
      company,
      job_description: jobDescription,
      difficulty,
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

/**
 * Ad-hoc TTS for a short line that didn't come from /start_interview or
 * /submit_answer (the between-question acknowledgements and the closing
 * line -- see InterviewScreen.tsx). Same best-effort shape as those: null
 * audio_base64 / empty visemes means voice isn't configured or synthesis
 * failed, callers fall back to text-only.
 */
export async function synthesizeSpeech(text: string): Promise<{ audio_base64: string | null; visemes: VisemeEvent[] }> {
  const res = await fetch(API + "/synthesize_speech", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ text }),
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
