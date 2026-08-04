"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import * as api from "@/lib/api";
import type { AvatarState, ReportResponse, StartInterviewResponse } from "@/lib/types";

// Rive uses canvas + WASM, which needs `window` -- load it client-only so
// the static export's build-time prerender doesn't choke on it.
const RiveAvatar = dynamic(() => import("./RiveAvatar"), { ssr: false });

const PATTERN = [0.4, 0.7, 0.5, 0.9, 0.6, 0.8, 0.3, 0.6, 0.75, 0.5, 0.65, 0.45];

interface InterviewScreenProps {
  threadId: string;
  initial: StartInterviewResponse;
  totalQ: number;
  topicMeta: string;
  onComplete: (report: ReportResponse) => void;
}

export default function InterviewScreen({ threadId, initial, totalQ, onComplete }: InterviewScreenProps) {
  const [qNum, setQNum] = useState(initial.question_number);
  const [question, setQuestion] = useState(initial.question);
  const [answer, setAnswer] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(true);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [lastFeedback, setLastFeedback] = useState("");
  const [showFeedback, setShowFeedback] = useState(false);
  const [pendingNext, setPendingNext] = useState<{ question_number: number; question: string } | null>(null);
  const [avatarState, setAvatarState] = useState<AvatarState>("idle");

  async function handleSubmit() {
    if (!answer.trim()) {
      setStatus("Write an answer before submitting.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setIsError(false);
    setStatus("NEXUS is scoring your answer…");
    setAvatarState("thinking");

    try {
      const data = await api.submitAnswer(threadId, answer.trim());
      setStatus("");
      setListening(false);

      if (data.is_complete) {
        const report = await api.getReport(threadId);
        onComplete(report);
        return;
      }

      const score = data.last_score ?? 0;
      setLastScore(score);
      setLastFeedback(data.last_feedback ?? "");
      setShowFeedback(true);
      setAvatarState(score >= 6 ? "happy" : "concerned");

      if (data.question_number != null && data.question) {
        setPendingNext({ question_number: data.question_number, question: data.question });
      }
    } catch (err) {
      setStatus("Could not submit answer — " + (err instanceof Error ? err.message : "unknown error"));
      setIsError(true);
      setAvatarState("idle");
    } finally {
      setBusy(false);
    }
  }

  function handleNext() {
    if (!pendingNext) return;
    setQNum(pendingNext.question_number);
    setQuestion(pendingNext.question);
    setAnswer("");
    setShowFeedback(false);
    setListening(true);
    setAvatarState("idle");
    setPendingNext(null);
  }

  const waveformBars = showFeedback && lastScore != null ? scoreHeights(lastScore) : null;

  return (
    <div className="screen" id="screen-interview">
      <RiveAvatar state={avatarState} />

      <div className="q-card">
        <div className="q-label">
          Q{String(qNum).padStart(2, "0")} / {String(totalQ).padStart(2, "0")}
        </div>
        <div className={`waveform ${listening ? "listening" : ""}`}>
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="bar"
              style={
                waveformBars
                  ? { height: waveformBars.heights[i] + "%", background: waveformBars.color }
                  : undefined
              }
            />
          ))}
        </div>
        <div className="q-text">{question}</div>
      </div>

      <textarea
        placeholder="Type your answer here…"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.ctrlKey) handleSubmit();
        }}
        disabled={showFeedback}
      />
      <div className="submit-row">
        <button className="btn-submit" disabled={busy || showFeedback} onClick={handleSubmit}>
          Submit answer
        </button>
      </div>
      <div className={`status-line ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>

      {showFeedback && lastScore != null && (
        <div className="feedback-card">
          <div className="feedback-score-row">
            <div className={`feedback-score ${lastScore >= 6 ? "strong" : "weak"}`}>{lastScore}/10</div>
            <div className="feedback-score-label">
              Examiner&apos;s
              <br />
              score
            </div>
          </div>
          <div className="feedback-text">{lastFeedback}</div>
          <div className="submit-row">
            <button className="btn-submit" onClick={handleNext}>
              Next question →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function scoreHeights(score: number): { heights: number[]; color: string } {
  const frac = Math.max(score, 1) / 10;
  const color = score >= 6 ? "var(--brass)" : "var(--flag)";
  return {
    heights: PATTERN.map((p) => Math.max(p * frac * 100, 8)),
    color,
  };
}
