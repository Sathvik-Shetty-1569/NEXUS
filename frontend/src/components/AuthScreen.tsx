"use client";

import { useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";

interface AuthScreenProps {
  onAuthenticated: (token: string) => void;
}

export default function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleAuth(path: "login" | "register") {
    if (!email.trim() || !password) {
      setStatus("Enter both email and password.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setStatus("Working…");
    setIsError(false);
    try {
      const fn = path === "login" ? api.login : api.register;
      const data = await fn(email.trim(), password);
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
          <div className="office-wordmark">
            NEXUS<span className="office-mark" />
          </div>
          <div className="office-title">Sign in</div>
          <div className="office-sub">Your interviews and history are tied to your account.</div>

          <button className="office-btn-primary" onClick={() => (window.location.href = api.googleLoginUrl())}>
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

          <button className="office-btn-primary" disabled={busy} onClick={() => handleAuth("login")}>
            Log in
          </button>
          <button className="office-btn-secondary" disabled={busy} onClick={() => handleAuth("register")}>
            Create account
          </button>
          <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
        </div>
      </div>
    </div>
  );
}
