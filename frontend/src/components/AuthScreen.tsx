"use client";

import { useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";

interface AuthScreenProps {
  onAuthenticated: (token: string) => void;
  onBack: () => void;
  onForgotPassword: () => void;
}

export default function AuthScreen({ onAuthenticated, onBack, onForgotPassword }: AuthScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleLogin() {
    if (!email.trim() || !password) {
      setStatus("Enter both email and password.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setStatus("Working…");
    setIsError(false);
    try {
      const data = await api.login(email.trim(), password);
      onAuthenticated(data.access_token);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Something went wrong.");
      setIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="office-auth-wrap" id="screen-auth">
      <OfficeBackdrop />

      <div className="office-card-wrap">
        <div className="office-room-plate">Interview Room 1</div>

        <div className="office-card">
          <div className="office-visitor-tag">Returning candidate</div>
          <div className="office-wordmark">
            NEXUS<span className="office-mark" />
          </div>
          <div className="office-title">Welcome back</div>
          <div className="office-sub">Sign back in and we&apos;ll have Interview Room 1 ready for you.</div>
          <div className="office-stamp-badge returning centered">Returning</div>

          {/* No name/gender query params here -- this is a returning user,
              their gender is already stored from the original signup. */}
          <button className="office-btn-primary" onClick={() => (window.location.href = api.googleLoginUrl("login"))}>
            Sign in with Google
          </button>

          <div className="office-divider">
            <div className="office-line" />
            <span>or</span>
            <div className="office-line" />
          </div>

          <div className="office-field">
            <label htmlFor="authEmail">Email</label>
            <input
              type="email"
              id="authEmail"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="office-field">
            <label htmlFor="authPassword">Password</label>
            <input
              type="password"
              id="authPassword"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button className="office-btn-primary" disabled={busy} onClick={handleLogin}>
            Log in
          </button>
          <button type="button" className="office-forgot-link" onClick={onForgotPassword}>
            Forgot password?
          </button>
          <button className="office-btn-secondary" onClick={onBack}>
            Back
          </button>
          <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
        </div>
      </div>
    </div>
  );
}
