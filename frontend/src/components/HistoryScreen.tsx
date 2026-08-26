"use client";

import { useEffect, useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";
import type { InterviewSummary } from "@/lib/types";

interface HistoryScreenProps {
  onBack: () => void;
}

type Outcome = "selected" | "borderline" | "rejected" | "unknown";

function outcomeFor(verdict: string | null): Outcome {
  if (!verdict) return "unknown";
  const v = verdict.toLowerCase();
  if (v.includes("strong hire") || v === "hire") return "selected";
  if (v.includes("lean no hire")) return "borderline";
  if (v.includes("no hire")) return "rejected";
  return "unknown";
}

export default function HistoryScreen({ onBack }: HistoryScreenProps) {
  const [interviews, setInterviews] = useState<InterviewSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .listInterviews()
      .then(setInterviews)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load your history."));
  }, []);

  return (
    <div className="office-setup-wrap" id="screen-history">
      <OfficeBackdrop />

      <div className="folder-wrap">
        <div className="office-desk-surface" aria-hidden="true" />
        <div className="office-room-plate">Interview Room 1</div>

        <div className="case-folder history-folder">
          <div className="folder-tab">Case File</div>

          <div className="office-wordmark">
            NEXUS<span className="office-mark" />
          </div>
          <div className="office-title">Your record</div>
          <div className="office-sub">Every interview you&apos;ve been through here, and how it went.</div>

          {error && <div className="office-status visible error">{error}</div>}

          {!interviews && !error && <div className="office-status visible">Pulling your file…</div>}

          {interviews && interviews.length === 0 && (
            <div className="office-status visible">No interviews yet — your first one will show up here.</div>
          )}

          {interviews && interviews.length > 0 && (
            <div className="history-list">
              {interviews.map((i) => {
                const outcome = i.is_complete ? outcomeFor(i.verdict) : "unknown";
                return (
                  <div className="history-row" key={i.thread_id}>
                    <div className="history-row-main">
                      <div className="history-role">{i.role}</div>
                      <div className="history-company">
                        {i.company} · {i.difficulty}
                      </div>
                    </div>
                    <div className="history-row-side">
                      <div className={`history-verdict outcome-${outcome}`}>
                        {i.is_complete ? i.verdict || "Unscored" : "In progress"}
                      </div>
                      <div className="history-date">{new Date(i.created_at).toLocaleDateString()}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <button className="office-btn-secondary" onClick={onBack} style={{ marginTop: 22 }}>
            Back to the lobby
          </button>
        </div>
      </div>
    </div>
  );
}
