"use client";

import { useEffect, useState } from "react";
import { parseReport } from "@/lib/parseReport";
import OfficeBackdrop from "./OfficeBackdrop";

interface ReportScreenProps {
  report: string;
  verdict: string | null;
  onRestart: () => void;
}

// A brief "the panel is deliberating" beat before the verdict reveal --
// pure suspense, no data dependency (the report/verdict are already fully
// available; this just delays showing them for effect). Skipped almost
// entirely under prefers-reduced-motion rather than removed outright, so
// the screen doesn't jump straight to a wall of text with zero transition.
type Phase = "deliberating" | "reveal";
const DELIBERATION_DURATION_MS = 2200;

type Outcome = "selected" | "borderline" | "rejected" | "unknown";

function outcomeFor(verdict: string | null): Outcome {
  if (!verdict) return "unknown";
  const v = verdict.toLowerCase();
  if (v.includes("strong hire") || v === "hire") return "selected";
  if (v.includes("lean no hire")) return "borderline";
  if (v.includes("no hire")) return "rejected";
  return "unknown";
}

const HEADLINE: Record<Outcome, string> = {
  selected: "You've been selected.",
  borderline: "So close — not quite this time.",
  rejected: "Not selected this round.",
  unknown: "Interview complete.",
};

const SUBHEADLINE: Record<Outcome, string> = {
  selected: "The panel reviewed the transcript and the decision is in.",
  borderline: "The panel reviewed the transcript — it was a close call.",
  rejected: "The panel reviewed the transcript and the decision is in.",
  unknown: "The panel has finished reviewing the transcript.",
};

/** Pulls "role @ company" back out of generate_report_node's header line
 *  ("## Interview Report: {role} @ {company} (difficulty)") so the
 *  headline can be personalized without threading role/company as
 *  separate props through the whole screen chain. */
function parseHeader(report: string): { role: string; company: string } | null {
  const m = report.match(/^## Interview Report: (.+?) @ (.+?) \(/);
  if (!m) return null;
  return { role: m[1], company: m[2] };
}

export default function ReportScreen({ report, verdict, onRestart }: ReportScreenProps) {
  const [phase, setPhase] = useState<Phase>("deliberating");

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setPhase("reveal"), reduceMotion ? 0 : DELIBERATION_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  const parsed = parseReport(report);
  const header = parseHeader(report);
  const outcome = outcomeFor(verdict);

  if (phase === "deliberating") {
    return (
      <div className="story-wrap">
        <OfficeBackdrop />
        <div className="story-scrim" />
        <div className="story-deliberating">
          <div className="story-kicker">Hiring decision</div>
          <div className="story-deliberating-text">The panel is reviewing your interview…</div>
        </div>
      </div>
    );
  }

  return (
    <div className={`story-wrap outcome-${outcome}`}>
      <OfficeBackdrop />
      <div className="story-scrim" />

      <div className="story-content">
        <div className="story-reveal">
          <div className="story-kicker">Hiring decision</div>
          <h1 className="story-headline">{HEADLINE[outcome]}</h1>
          <div className="story-subheadline">
            {SUBHEADLINE[outcome]}
            {header && (
              <>
                {" "}
                You interviewed for <strong>{header.role}</strong> at <strong>{header.company}</strong>.
              </>
            )}
          </div>
          {verdict && <div className={`story-verdict-badge outcome-${outcome}`}>{verdict}</div>}
        </div>

        <div className="story-card">
          <div className="report-summary">{parsed.summary}</div>

          <div className="section-label">Strengths</div>
          <div className="tag-row">
            {parsed.strengths.length > 0 ? (
              parsed.strengths.map((s, i) => (
                <div className="tag strength" key={i}>
                  {s}
                </div>
              ))
            ) : (
              <div className="tag strength">none flagged</div>
            )}
          </div>

          <div className="section-label">Weak areas</div>
          <div className="tag-row">
            {parsed.weakAreas.length > 0 ? (
              parsed.weakAreas.map((s, i) => (
                <div className="tag weak" key={i}>
                  {s}
                </div>
              ))
            ) : (
              <div className="tag weak">none flagged</div>
            )}
          </div>

          <div className="section-label">Study plan</div>
          <ul className="plan-list">
            {parsed.studyPlan.map((s, i) => (
              <li key={i}>
                <span className="plan-num">{String(i + 1).padStart(2, "0")}</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>

          <div className="report-actions">
            <button className="office-btn-primary" onClick={onRestart}>
              Start another interview
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
