"use client";

import { useEffect, useRef, useState } from "react";
import * as api from "@/lib/api";
import type { AvatarState, ReportResponse, StartInterviewResponse, VisemeEvent } from "@/lib/types";
import LipSyncAvatar from "./LipSyncAvatar";
import { useVoiceAnswer } from "@/lib/useVoiceAnswer";
import { PRODUCT_NAME } from "@/lib/brand";

interface InterviewScreenProps {
  threadId: string;
  initial: StartInterviewResponse;
  topicMeta: string;
  onComplete: (report: ReportResponse) => void;
}

// The request/response lifecycle around a single answer. The voice hook's
// own status ("idle" | "listening" | "review" | "unsupported") drives the
// UI while stage is "question" -- these two only cover what the voice hook
// can't know about: waiting on the backend, and the beats between answers.
//
// Deliberately no "feedback" stage -- real interviews don't grade out loud.
// The backend still returns last_score/last_feedback per answer (see
// api.submitAnswer), we just don't render them; the candidate gets the full
// read from ReportScreen once the interview completes.
type Stage = "welcome" | "question" | "submitting" | "transition" | "closing";

// Short, spoken acknowledgement lines between answers -- picked client-side,
// then sent through /synthesize_speech (same TTS + lip-sync path as
// questions) so the interviewer actually says them, not just displays them.
const TRANSITION_LINES = [
  "Noted. Let's keep going.",
  "Alright — next one.",
  "Okay, moving on.",
  "Got it. One more.",
  "Understood — let's continue.",
  "Thanks. Next question coming up.",
];

// Spoken once, when the graph reports is_complete -- before handing off to
// ReportScreen's own "the panel is deliberating" beat.
const CLOSING_LINES = [
  "Okay, I've made my decision — we'll get back to you.",
  "Alright, that's everything I need. We'll follow up soon.",
  "Okay. I have what I need here — you'll hear from us shortly.",
];

const WELCOME_MIN_DURATION_MS = 1200;
const TRANSITION_MIN_DURATION_MS = 1400;
const CLOSING_MIN_DURATION_MS = 2200;
// Safety net only -- normally the spoken line's own onPlaybackEnd ends the
// beat. Guards against a rare stuck-audio-event edge case so the screen
// can never hang here indefinitely.
const SPEAKING_MAX_WAIT_MS = 8000;

function pick(lines: string[]): string {
  return lines[Math.floor(Math.random() * lines.length)];
}

/** topicMeta is "{role} @ {company} · {difficulty}" -- pull the role back
 *  out for a personalized opening line rather than a generic one. */
function welcomeLineFor(topicMeta: string): string {
  const role = topicMeta.split(" @ ")[0]?.trim();
  return role
    ? `Hi, thanks for coming in today. Let's talk through the ${role} role.`
    : "Hi, thanks for coming in today. Let's get started.";
}

/** Best-effort TTS for a line that isn't a question -- same fallback
 *  philosophy as the backend's own _synthesize: never let a voice failure
 *  block the interview flow, just fall back to text-only (no audio). */
async function trySynthesize(text: string): Promise<{ audio_base64: string | null; visemes: VisemeEvent[] }> {
  try {
    return await api.synthesizeSpeech(text);
  } catch {
    return { audio_base64: null, visemes: [] };
  }
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="26" height="26" aria-hidden="true">
      <path d="M12 15a3 3 0 003-3V6a3 3 0 10-6 0v6a3 3 0 003 3z" fill="currentColor" />
      <path
        d="M19 11a7 7 0 01-14 0M12 19v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="22" height="22" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  );
}

export default function InterviewScreen({ threadId, initial, topicMeta, onComplete }: InterviewScreenProps) {
  const [qNum, setQNum] = useState(initial.question_number);
  const [question, setQuestion] = useState(initial.question);
  const [stage, setStage] = useState<Stage>("welcome");
  const [spokenLine, setSpokenLine] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [pendingNext, setPendingNext] = useState<{
    question_number: number;
    question: string;
    audio_base64: string | null;
    visemes: VisemeEvent[];
  } | null>(null);
  const [avatarState, setAvatarState] = useState<AvatarState>("idle");
  // Deliberately NOT initialized from initial.audio_base64/.visemes -- Q1's
  // audio shouldn't play under the welcome greeting's own audio. It gets
  // set once the welcome->question transition actually happens, below.
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [visemes, setVisemes] = useState<VisemeEvent[]>([]);
  const [fallbackText, setFallbackText] = useState("");

  const voice = useVoiceAnswer();

  // "transition"/"closing"/"welcome" only advance once both a minimum
  // readable duration AND the spoken line's own playback have finished --
  // whichever is slower. Refs (not state) because they're read from a
  // timeout callback and LipSyncAvatar's onPlaybackEnd, neither of which
  // should itself trigger a re-render just to track "are we done waiting."
  const minDurationDoneRef = useRef(false);
  const audioDoneRef = useRef(false);
  const advancedRef = useRef(false);
  const pendingReportRef = useRef<{ threadId: string } | null>(null);

  // Spoken welcome greeting, fetched once on mount -- the "welcome" stage
  // stays silent (subtitle blank, avatar idle) until this resolves, then
  // the dual-gate effect below picks it up and speaks it. Same best-effort
  // fallback as every other spoken line: no TTS configured/failed just
  // means the greeting is skipped near-instantly (WELCOME_MIN_DURATION_MS
  // still gives a beat before jumping to Q1).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const line = welcomeLineFor(topicMeta);
      const speech = await trySynthesize(line);
      if (cancelled) return;
      setSpokenLine(line);
      setAudioBase64(speech.audio_base64);
      setVisemes(speech.visemes);
      audioDoneRef.current = !speech.audio_base64;
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A fatal voice error (mic blocked, no mic found) shares the same status
  // toast the submit-error path uses -- otherwise a permission denial just
  // silently drops the user into the review state with nothing said and no
  // explanation. Computed directly at render rather than mirrored via an
  // effect: voice.error already only changes on start()/reset() (cleared)
  // or a real error (set), so there's no derived-state loop to guard against.
  const displayStatus = voice.error || status;
  const displayIsError = Boolean(voice.error) || isError;

  async function handleSubmit(answer: string) {
    if (!answer.trim()) {
      setStatus("Didn't catch an answer -- try again.");
      setIsError(true);
      return;
    }
    setStage("submitting");
    setIsError(false);
    setStatus("");
    setAvatarState("thinking");

    try {
      const data = await api.submitAnswer(threadId, answer.trim());

      if (data.is_complete) {
        // data.last_score / data.last_feedback are intentionally not read
        // here -- see the Stage comment above.
        const line = pick(CLOSING_LINES);
        const speech = await trySynthesize(line);
        setSpokenLine(line);
        setAudioBase64(speech.audio_base64);
        setVisemes(speech.visemes);
        audioDoneRef.current = !speech.audio_base64; // nothing to wait for if TTS is off/failed
        pendingReportRef.current = { threadId };
        setAvatarState("idle");
        setStage("closing");
        return;
      }

      const line = pick(TRANSITION_LINES);
      const speech = await trySynthesize(line);
      setSpokenLine(line);
      setAudioBase64(speech.audio_base64);
      setVisemes(speech.visemes);
      audioDoneRef.current = !speech.audio_base64;
      setAvatarState("idle");
      setStage("transition");

      if (data.question_number != null && data.question) {
        setPendingNext({
          question_number: data.question_number,
          question: data.question,
          audio_base64: data.audio_base64,
          visemes: data.visemes,
        });
      }
    } catch (err) {
      setStatus("Could not submit answer — " + (err instanceof Error ? err.message : "unknown error"));
      setIsError(true);
      setAvatarState("idle");
      setStage("question");
      voice.reset();
    }
  }

  function handleNext() {
    if (!pendingNext) return;
    setQNum(pendingNext.question_number);
    setQuestion(pendingNext.question);
    setAudioBase64(pendingNext.audio_base64);
    setVisemes(pendingNext.visemes);
    setFallbackText("");
    setStatus("");
    setStage("question");
    setAvatarState("idle");
    setPendingNext(null);
    voice.reset();
  }

  async function finishInterview() {
    const target = pendingReportRef.current;
    if (!target) return;
    try {
      const report = await api.getReport(target.threadId);
      onComplete(report);
    } catch (err) {
      setStatus("Could not load your report — " + (err instanceof Error ? err.message : "unknown error"));
      setIsError(true);
    }
  }

  function handleMicTap() {
    setStatus("");
    setIsError(false);
    voice.start();
    setAvatarState("listening");
  }

  function handleStopTap() {
    voice.stop();
  }

  function handleRedo() {
    voice.reset();
    setAvatarState("idle");
  }

  function handleFallbackSubmit(e: React.FormEvent) {
    e.preventDefault();
    handleSubmit(fallbackText);
  }

  // "welcome", "transition", and "closing" all wait on BOTH a minimum
  // readable duration and the spoken line's own audio finishing (whichever
  // runs longer) via the two refs above, so a short line's audio can't get
  // cut off and a long line can't rush past before it's done playing.
  // "welcome" specifically also waits on spokenLine itself -- the mount
  // effect above sets it asynchronously, so this effect has to re-run once
  // that lands rather than arming timers against a greeting that hasn't
  // been fetched yet (spokenLine is in the dep list for exactly this).
  // Enter/Space force-advances past any of these for anyone who doesn't
  // want to wait; SPEAKING_MAX_WAIT_MS is a pure safety net in case an
  // audio event never fires.
  useEffect(() => {
    if (stage !== "welcome" && stage !== "transition" && stage !== "closing") return;
    if (stage === "welcome" && !spokenLine) return; // greeting not fetched yet

    advancedRef.current = false;
    minDurationDoneRef.current = false;

    function doAdvance() {
      if (advancedRef.current) return;
      advancedRef.current = true;
      if (stage === "welcome") {
        // Q1's audio starts here, not at mount -- see the audioBase64
        // useState comment above.
        setAudioBase64(initial.audio_base64);
        setVisemes(initial.visemes);
        setStage("question");
      } else if (stage === "transition") handleNext();
      else finishInterview();
    }

    function maybeAdvance() {
      if (minDurationDoneRef.current && audioDoneRef.current) doAdvance();
    }

    const minDuration =
      stage === "welcome" ? WELCOME_MIN_DURATION_MS : stage === "transition" ? TRANSITION_MIN_DURATION_MS : CLOSING_MIN_DURATION_MS;
    const minTimer = setTimeout(() => {
      minDurationDoneRef.current = true;
      maybeAdvance();
    }, minDuration);

    const maxTimer = setTimeout(doAdvance, SPEAKING_MAX_WAIT_MS);

    function onKey(e: KeyboardEvent) {
      if (e.key === "Enter" || e.key === " ") doAdvance();
    }
    window.addEventListener("keydown", onKey);

    return () => {
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, pendingNext, spokenLine]);

  function handleAudioPlaybackEnd() {
    audioDoneRef.current = true;
    if (minDurationDoneRef.current && !advancedRef.current) {
      // Mirrors maybeAdvance() above -- duplicated rather than shared since
      // this fires from LipSyncAvatar, outside the effect's closure.
      advancedRef.current = true;
      if (stage === "welcome") {
        setAudioBase64(initial.audio_base64);
        setVisemes(initial.visemes);
        setStage("question");
      } else if (stage === "transition") handleNext();
      else if (stage === "closing") finishInterview();
    }
  }

  const subtitleText =
    stage === "submitting"
      ? `${PRODUCT_NAME} is weighing your answer…`
      : stage === "welcome" || stage === "transition" || stage === "closing"
        ? spokenLine
        : voice.status === "listening"
          ? voice.transcript || "Listening…"
          : voice.status === "review"
            ? voice.transcript
            : question;

  const subtitleLabel =
    stage === "welcome" || stage === "transition" || stage === "closing"
      ? PRODUCT_NAME
      : voice.status === "listening" || voice.status === "review"
        ? "You"
          : `Question ${String(qNum).padStart(2, "0")}`;

  return (
    <div className="interview-frame">
      <LipSyncAvatar audioBase64={audioBase64} visemes={visemes} onPlaybackEnd={handleAudioPlaybackEnd} />

      <div className="interview-hud">
        <div className="hud-qcounter">Q{String(qNum).padStart(2, "0")}</div>
      </div>

      <div className="subtitle-zone">
        <div className={`subtitle-card mood-${avatarState}`}>
          <div className="subtitle-label">{subtitleLabel}</div>
          <div className="subtitle-text">{subtitleText}</div>
        </div>

        <div className="voice-controls">
          {voice.status === "unsupported" ? (
            (stage === "question") && (
              <form className="fallback-answer-row" onSubmit={handleFallbackSubmit}>
                <input
                  value={fallbackText}
                  onChange={(e) => setFallbackText(e.target.value)}
                  placeholder="Voice input isn't supported in this browser — type your answer"
                  autoFocus
                />
                <button type="submit" className="pill-btn send" disabled={!fallbackText.trim()}>
                  Send
                </button>
              </form>
            )
          ) : (
            <>
              {stage === "question" && voice.status === "idle" && (
                <button className="mic-btn" onClick={handleMicTap} aria-label="Start answering">
                  <MicIcon />
                </button>
              )}

              {stage === "question" && voice.status === "listening" && (
                <button className="mic-btn recording" onClick={handleStopTap} aria-label="Stop and review">
                  <StopIcon />
                </button>
              )}

              {stage === "question" && voice.status === "review" && (
                <div className="review-actions">
                  <button className="pill-btn redo" onClick={handleRedo}>
                    Redo
                  </button>
                  <button
                    className="pill-btn send"
                    onClick={() => handleSubmit(voice.transcript)}
                    disabled={!voice.transcript.trim()}
                  >
                    Send answer
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className={`status-toast ${displayStatus ? "visible" : ""} ${displayIsError ? "error" : ""}`}>
          {displayStatus}
        </div>
      </div>
    </div>
  );
}
