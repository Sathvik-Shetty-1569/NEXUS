"use client";

import { useEffect, useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";
import Wordmark from "./Wordmark";
import { PRODUCT_NAME } from "@/lib/brand";
import type { Difficulty, InterviewOptions, StartInterviewResponse } from "@/lib/types";

const DIFFICULTIES: Difficulty[] = ["easy", "medium", "hard"];

type TargetMode = "company" | "posting";

interface SetupScreenProps {
  onStarted: (res: StartInterviewResponse, role: string, company: string, difficulty: Difficulty) => void;
}

function LinkIcon() {
  return (
    <svg className="attach-mode-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9.5 14.5L14.5 9.5M11 6.5L12.3 5.2a3.5 3.5 0 015 5L16 11.5M13 17.5l-1.3 1.3a3.5 3.5 0 01-5-5L8 12.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg className="attach-mode-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15.5 4.5l4 4L8 20H4v-4L15.5 4.5z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function SetupScreen({ onStarted }: SetupScreenProps) {
  const [options, setOptions] = useState<InterviewOptions | null>(null);
  const [role, setRole] = useState("");
  const [customRole, setCustomRole] = useState("");
  // Typed in when the "Other" preset is picked -- sent to the backend
  // instead of the literal "Other" (see effectiveRole below). role stays
  // the raw dropdown value so the select's checked option is unaffected.
  const effectiveRole = role === "Other" ? customRole : role;

  const [targetMode, setTargetMode] = useState<TargetMode>("company");
  const [company, setCompany] = useState("");
  const [postingCompany, setPostingCompany] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [jobUrl, setJobUrl] = useState("");
  const [jdMode, setJdMode] = useState<"url" | "paste">("url");
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchMessage, setFetchMessage] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  const [fetchOk, setFetchOk] = useState(false);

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
    setFetchOk(false);
    try {
      const res = await api.extractJobUrl(jobUrl.trim());
      if (res.success) {
        setJobDescription(res.job_description);
        setFetchMessage("Pulled the posting into the file below — check it over, then begin.");
        setFetchFailed(false);
        setFetchOk(true);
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
    if (!effectiveRole.trim() || !effectiveCompany.trim()) {
      setStatus(
        role === "Other" ? "Type the role you're targeting to continue." : "Pick a role and a company to continue."
      );
      setIsError(true);
      return;
    }
    setBusy(true);
    setIsError(false);
    setStatus("Scanning the role against your target company's bar…");
    try {
      const res = await api.startInterview(effectiveRole.trim(), effectiveCompany.trim(), jobDescription.trim(), difficulty);
      setStatus("");
      onStarted(res, effectiveRole.trim(), effectiveCompany.trim(), difficulty);
    } catch (err) {
      setStatus("Could not start interview — " + (err instanceof Error ? err.message : "unknown error"));
      setIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="office-setup-wrap" id="screen-setup">
      <OfficeBackdrop />

      <div className="folder-wrap">
        <div className="office-desk-surface" aria-hidden="true" />

        <div className="office-room-plate">Interview Room 1</div>

        <div className="case-folder">
          <div className="folder-tab">Case Brief</div>

          <Wordmark variant="office" />
          <div className="office-title">Let&apos;s build your case file</div>
          <div className="office-sub">
            Tell {PRODUCT_NAME} which role and company you&apos;re targeting — it builds the hiring bar for that role,
            questions you against it for as long as it takes to be sure, and hands you a real verdict on whether
            you&apos;d clear it.
          </div>

          <div className="office-field">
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

            {role === "Other" && (
              <input
                type="text"
                id="customRole"
                style={{ marginTop: 10 }}
                placeholder="Type the role you're targeting, e.g. Solutions Architect"
                value={customRole}
                onChange={(e) => setCustomRole(e.target.value)}
                autoFocus
              />
            )}
          </div>

          {effectiveRole.trim() && (
            <>
              <div className="office-field">
                <label>2. How do you want to set the target?</label>
                <div className="office-chip-row">
                  <div
                    className={`office-chip ${targetMode === "company" ? "selected" : ""}`}
                    onClick={() => setTargetMode("company")}
                    tabIndex={0}
                    role="button"
                  >
                    Pick a company
                  </div>
                  <div
                    className={`office-chip ${targetMode === "posting" ? "selected" : ""}`}
                    onClick={() => setTargetMode("posting")}
                    tabIndex={0}
                    role="button"
                  >
                    I have the job posting
                  </div>
                </div>

                {targetMode === "company" ? (
                  <>
                    <div className="office-field-hint">
                      No specific listing yet — {PRODUCT_NAME} builds a general hiring bar from public knowledge of how this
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
                    <div className="office-field-hint">
                      {PRODUCT_NAME} reads the actual requirements from this posting instead of guessing — the most accurate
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

                    <div className="office-attach-box">
                      <div className="office-field-hint" style={{ marginTop: 0, marginBottom: 10 }}>
                        How do you want to hand over the posting?
                      </div>

                      <div className="attach-mode-row">
                        <div
                          className={`attach-mode-option ${jdMode === "url" ? "selected" : ""}`}
                          onClick={() => setJdMode("url")}
                          tabIndex={0}
                          role="button"
                        >
                          <LinkIcon />
                          <div>
                            <div className="attach-mode-label">Paste a link</div>
                            <div className="attach-mode-desc">
                              Drop the posting&apos;s URL — {PRODUCT_NAME} fetches and reads the page for you.
                            </div>
                          </div>
                        </div>
                        <div
                          className={`attach-mode-option ${jdMode === "paste" ? "selected" : ""}`}
                          onClick={() => setJdMode("paste")}
                          tabIndex={0}
                          role="button"
                        >
                          <PencilIcon />
                          <div>
                            <div className="attach-mode-label">Write it in</div>
                            <div className="attach-mode-desc">
                              No link handy — type or paste the requirements straight into the file.
                            </div>
                          </div>
                        </div>
                      </div>

                      {jdMode === "url" && (
                        <div className="office-url-row" style={{ marginTop: 14 }}>
                          <input
                            type="url"
                            placeholder="https://job-boards.greenhouse.io/company/jobs/12345"
                            value={jobUrl}
                            onChange={(e) => setJobUrl(e.target.value)}
                          />
                          <button
                            type="button"
                            className="office-btn-secondary office-fetch-btn"
                            disabled={fetchingUrl}
                            onClick={handleFetchUrl}
                          >
                            {fetchingUrl ? "Fetching…" : "Fetch"}
                          </button>
                        </div>
                      )}

                      {fetchMessage && !fetchOk && (
                        <div className={`office-status visible ${fetchFailed ? "error" : ""}`} style={{ textAlign: "left" }}>
                          {fetchMessage}
                        </div>
                      )}
                      {fetchOk && <div className="office-stamp-badge">Attached ✓</div>}

                      <textarea
                        className="office-textarea"
                        rows={6}
                        placeholder={
                          jdMode === "url"
                            ? "Fetched posting text will appear here — review it before starting, edit if anything looks off."
                            : "Paste or type the job requirements here."
                        }
                        value={jobDescription}
                        onChange={(e) => {
                          setJobDescription(e.target.value);
                          setFetchOk(false);
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="office-field">
                <label>Difficulty</label>
                <div className="office-chip-row">
                  {DIFFICULTIES.map((d) => (
                    <div
                      key={d}
                      className={`office-chip ${difficulty === d ? "selected" : ""}`}
                      onClick={() => setDifficulty(d)}
                      tabIndex={0}
                      role="button"
                    >
                      {d}
                    </div>
                  ))}
                </div>
              </div>

              <button className="office-btn-primary" disabled={busy || !effectiveCompany.trim()} onClick={handleStart}>
                Begin interview
              </button>
              <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
