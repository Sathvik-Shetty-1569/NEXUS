"use client";

import { useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";
import type { Gender } from "@/lib/types";

interface SignUpFlowProps {
  onAuthenticated: (token: string) => void;
  onBack: () => void;
}

type Step = "details" | "method";

export default function SignUpFlow({ onAuthenticated, onBack }: SignUpFlowProps) {
  const [step, setStep] = useState<Step>("details");
  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  function goToMethod() {
    if (!name.trim()) {
      setStatus("Enter your name.");
      setIsError(true);
      return;
    }
    if (!gender) {
      setStatus("Select your gender.");
      setIsError(true);
      return;
    }
    setStatus("");
    setIsError(false);
    setStep("method");
  }

  function handleGoogleSignup() {
    // name/gender collected above ride through Google's OAuth `state` param
    // and get attached to the new user server-side on callback -- see
    // app/auth/routes.py _encode_state / google_callback.
    window.location.href = api.googleLoginUrl("signup", name.trim(), gender!);
  }

  async function handleEmailSignup() {
    if (!email.trim() || !password) {
      setStatus("Enter both email and password.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setStatus("Creating your account…");
    setIsError(false);
    try {
      const data = await api.register(email.trim(), password, name.trim(), gender!);
      onAuthenticated(data.access_token);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Something went wrong.");
      setIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="office-auth-wrap" id="screen-signup">
      <OfficeBackdrop />

      <div className="office-card-wrap">
        <div className="office-room-plate">Interview Room 1</div>

        <div className="office-card">
          <div className="office-wordmark">
            NEXUS<span className="office-mark" />
          </div>

          {step === "details" && (
            <>
              <div className="office-visitor-tag">First visit</div>
              <div className="office-title">Let&apos;s check you in</div>
              <div className="office-sub">
                A couple of details and we&apos;ll open your visitor badge for Interview Room 1 — this is the name
                the interviewer will call out when it&apos;s your turn.
              </div>

              <div className="office-field">
                <label htmlFor="signupName">Name</label>
                <input
                  type="text"
                  id="signupName"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="office-field">
                <label>Gender</label>
                <div className="office-gender-row">
                  <button
                    type="button"
                    className={`office-btn-secondary${gender === "female" ? " office-selected" : ""}`}
                    onClick={() => setGender("female")}
                  >
                    Female
                  </button>
                  <button
                    type="button"
                    className={`office-btn-secondary${gender === "male" ? " office-selected" : ""}`}
                    onClick={() => setGender("male")}
                  >
                    Male
                  </button>
                </div>
              </div>

              <button className="office-btn-primary" onClick={goToMethod}>
                Next
              </button>
              <button className="office-btn-secondary" onClick={onBack}>
                Back
              </button>
              <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
            </>
          )}

          {step === "method" && (
            <>
              <div className="office-title">Almost in, {name}</div>
              <div className="office-sub">One more step — how do you want to sign in from now on?</div>
              <div className="office-stamp-badge new-badge centered">New badge</div>

              <button className="office-btn-primary" onClick={handleGoogleSignup}>
                Sign up with Google
              </button>

              <div className="office-divider">
                <div className="office-line" />
                <span>or</span>
                <div className="office-line" />
              </div>

              <div className="office-field">
                <label htmlFor="signupEmail">Email</label>
                <input
                  type="email"
                  id="signupEmail"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="office-field">
                <label htmlFor="signupPassword">Password</label>
                <input
                  type="password"
                  id="signupPassword"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <button className="office-btn-primary" disabled={busy} onClick={handleEmailSignup}>
                Create account
              </button>
              <button className="office-btn-secondary" onClick={() => setStep("details")}>
                Back
              </button>
              <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
