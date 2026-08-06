"use client";

import { parseReport } from "@/lib/parseReport";

interface ReportScreenProps {
  report: string;
  verdict: string | null;
  onRestart: () => void;
}

function verdictClass(verdict: string | null): string {
  if (!verdict) return "";
  const v = verdict.toLowerCase();
  if (v.includes("strong hire")) return "verdict-strong-hire";
  if (v === "hire" || v.includes(" hire") === false) return "verdict-hire";
  if (v.includes("lean no hire")) return "verdict-lean-no-hire";
  if (v.includes("no hire")) return "verdict-no-hire";
  return "";
}

export default function ReportScreen({ report, verdict, onRestart }: ReportScreenProps) {
  const parsed = parseReport(report);

  return (
    <div className="screen" id="screen-report">
      <div className="report-header">
        <div className="report-title">Interview complete</div>
        {verdict && <div className={`verdict-banner ${verdictClass(verdict)}`}>{verdict}</div>}
        <div className="report-summary">{parsed.summary}</div>
      </div>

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
        <button className="btn-secondary" onClick={onRestart}>
          Start another interview
        </button>
      </div>
    </div>
  );
}
