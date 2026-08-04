import type { ParsedReport } from "./types";

function section(report: string, label: string): string {
  const re = new RegExp("\\*\\*" + label + ":\\*\\*\\n([\\s\\S]*?)(?=\\n\\*\\*|$)");
  const m = report.match(re);
  return m ? m[1].trim() : "";
}

function toList(raw: string): string[] {
  return raw
    .split("\n")
    .map((s) => s.replace(/^- /, "").trim())
    .filter(Boolean);
}

export function parseReport(report: string): ParsedReport {
  const summary = (report.split("\n\n")[1] || "").trim();
  return {
    summary,
    strengths: toList(section(report, "Strengths")),
    weakAreas: toList(section(report, "Weak Areas")),
    studyPlan: toList(section(report, "Study Plan")),
  };
}
