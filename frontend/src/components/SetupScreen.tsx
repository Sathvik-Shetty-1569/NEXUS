"use client";

import { useEffect, useState } from "react";
import * as api from "@/lib/api";
import type { Difficulty, InterviewOptions, StartInterviewResponse } from "@/lib/types";

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

type TargetMode = "company" | "posting";

interface SetupScreenProps {
  onStarted: (res: StartInterviewResponse, role: string, company: string, difficulty: Difficulty) => void;
}

export default function SetupScreen({ onStarted }: SetupScreenProps) {
  const [options, setOptions] = useState<InterviewOptions | null>(null);
  const [role, setRole] = useState("");

  const [targetMode, setTargetMode] = useState<TargetMode>("company");
  const [company, setCompany] = useState("");
  const [postingCompany, setPostingCompany] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [jdMode, setJdMode] = useState<"url" | "paste">("url");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchMessage, setFetchMessage] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);

  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const opts = await api.getInterviewOptions();
        setOptions(opts);
      } catch {
        // Falls back to plain text inputs below if this fails -- setup
        // still works, it just won't have the dropdown option lists.
      }
    })();
  }, []);

  async function handleFetchUrl() {
    if (!jobUrl.trim()) return;
    setFetchingUrl(true);
    setFetchMessage("");
    setFetchFailed(false);
    try {
      const res = await api.extractJobUrl(jobUrl.trim());
      if (res.success) {
        setJobDescription(res.job_description);
        setFetchMessage("Pulled the job text below — check it looks right, then begin.");
        setFetchFailed(false);
      } else {
        setFetchMessage(res.message || "Couldn't read that page.");
        setFetchFailed(true);
        setJdMode("paste");
      }
    } catch (err) {
      setFetchMessage("Couldn't reach that URL — " + (err instanceof Error ? err.message : "unknown error"));
      setFetchFailed(true);
      setJdMode("paste");
    } finally {
      setFetchingUrl(false);
    }
  }

  const effectiveCompany = targetMode === "company" ? company : postingCompany;

  async function handleStart() {
    if (!role.trim() || !effectiveCompany.trim()) {
      setStatus("Pick a role and a company to continue.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setIsError(false);
    setStatus("Scanning the role against your target company's bar…");
    try {
      const res = await api.startInterview(role.trim(), effectiveCompany.trim(), jobDescription.trim(), difficulty);
      setStatus("");
      onStarted(res, role.trim(), effectiveCompany.trim(), difficulty);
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
        Tell NEXUS which role and company you&apos;re targeting — it builds the hiring bar for that role, questions
        you against it for as long as it takes to be sure, and gives you a real verdict on whether you&apos;d clear
        it.
      </div>

      <div className="field">
        <label htmlFor="roleSelect">1. What role are you interviewing for?</label>
        {options ? (
          <select id="roleSelect" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="" disabled>
              Select a role…
            </option>
            {options.roles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="text"
            id="roleSelect"
            placeholder="e.g. AI / LLM Engineer"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        )}
      </div>

      {role.trim() && (
        <>
          <div className="field">
            <label>2. How do you want to set the target?</label>
            <div className="chip-row">
              <div
                className={`chip ${targetMode === "company" ? "selected" : ""}`}
                onClick={() => setTargetMode("company")}
                tabIndex={0}
                role="button"
              >
                Pick a company
              </div>
              <div
                className={`chip ${targetMode === "posting" ? "selected" : ""}`}
                onClick={() => setTargetMode("posting")}
                tabIndex={0}
                role="button"
              >
                I have the job posting
              </div>
            </div>

            {targetMode === "company" ? (
              <>
                <div className="field-hint">
                  No specific listing yet — NEXUS builds a general hiring bar from public knowledge of how this
                  company interviews. Good for practice, not sourced from a real posting.
                </div>
                <div style={{ marginTop: 12 }}>
                  {options ? (
                    <select value={company} onChange={(e) => setCompany(e.target.value)}>
                      <option value="" disabled>
                        Select a company…
                      </option>
                      {options.companies.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder="e.g. Google, or a startup name"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                    />
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="field-hint">
                  NEXUS reads the actual requirements from this posting instead of guessing — the most accurate
                  option, if you already have one in hand.
                </div>
                <div style={{ marginTop: 12 }}>
                  <input
                    type="text"
                    placeholder="Company name"
                    value={postingCompany}
                    onChange={(e) => setPostingCompany(e.target.value)}
                  />
                </div>

                <div className="jd-box">
                  <div className="chip-row">
                    <div
                      className={`chip ${jdMode === "url" ? "selected" : ""}`}
                      onClick={() => setJdMode("url")}
                      tabIndex={0}
                      role="button"
                    >
                      Paste link
                    </div>
                    <div
                      className={`chip ${jdMode === "paste" ? "selected" : ""}`}
                      onClick={() => setJdMode("paste")}
                      tabIndex={0}
                      role="button"
                    >
                      Write / paste text
                    </div>
                  </div>

                  {jdMode === "url" && (
                    <div className="jd-url-row">
                      <input
                        type="url"
                        placeholder="https://job-boards.greenhouse.io/company/jobs/12345"
                        value={jobUrl}
                        onChange={(e) => setJobUrl(e.target.value)}
                      />
                      <button type="button" className="btn-secondary" disabled={fetchingUrl} onClick={handleFetchUrl}>
                        {fetchingUrl ? "Fetching…" : "Fetch"}
                      </button>
                    </div>
                  )}

                  {fetchMessage && (
                    <div className={`status-line visible ${fetchFailed ? "error" : ""}`}>{fetchMessage}</div>
                  )}

                  <textarea
                    rows={6}
                    placeholder={
                      jdMode === "url"
                        ? "Fetched job text will appear here — review it before starting, edit if anything looks off."
                        : "Paste or type the job requirements here."
                    }
                    value={jobDescription}
                    onChange={(e) => setJobDescription(e.target.value)}
                  />
                </div>
              </>
            )}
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

          <button className="btn-primary" disabled={busy || !effectiveCompany.trim()} onClick={handleStart}>
            Begin interview
          </button>
          <div className={`status-line ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
        </>
      )}
    </div>
  );
}
