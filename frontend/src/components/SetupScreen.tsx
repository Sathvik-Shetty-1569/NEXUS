"use client";

import { useState } from "react";
import * as api from "@/lib/api";
import type { Difficulty, StartInterviewResponse } from "@/lib/types";

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];
const COUNTS = [3, 5, 7, 10];

interface SetupScreenProps {
  onStarted: (res: StartInterviewResponse, topic: string, difficulty: Difficulty, totalQ: number) => void;
}

export default function SetupScreen({ onStarted }: SetupScreenProps) {
  const [topic, setTopic] = useState("System Design");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [count, setCount] = useState(5);
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleStart() {
    if (!topic.trim()) {
      setStatus("Enter a topic to continue.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setIsError(false);
    setStatus("Starting interview…");
    try {
      const res = await api.startInterview(topic.trim(), difficulty, count);
      setStatus("");
      onStarted(res, topic.trim(), difficulty, count);
    } catch (err) {
      setStatus("Could not start interview — " + (err instanceof Error ? err.message : "unknown error"));
      setIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen" id="screen-setup">
      <div className="setup-title">Start a mock interview</div>
      <div className="setup-sub">
        NEXUS asks, scores, and tracks your weak areas — then hands you a study plan built from what actually
        happened.
      </div>

      <div className="field">
        <label htmlFor="topicInput">Topic</label>
        <input
          type="text"
          id="topicInput"
          placeholder="e.g. System Design, Python DSA, Behavioral"
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
        />
      </div>

      <div className="field">
        <label>Difficulty</label>
        <div className="chip-row">
          {DIFFICULTIES.map((d) => (
            <div
              key={d}
              className={`chip ${difficulty === d ? "selected" : ""}`}
              onClick={() => setDifficulty(d)}
              tabIndex={0}
              role="button"
            >
              {d}
            </div>
          ))}
        </div>
      </div>

      <div className="field">
        <label>Questions</label>
        <div className="chip-row">
          {COUNTS.map((c) => (
            <div
              key={c}
              className={`chip ${count === c ? "selected" : ""}`}
              onClick={() => setCount(c)}
              tabIndex={0}
              role="button"
            >
              {c}
            </div>
          ))}
        </div>
      </div>

      <button className="btn-primary" disabled={busy} onClick={handleStart}>
        Begin interview
      </button>
      <div className={`status-line ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
    </div>
  );
}
