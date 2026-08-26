"use client";

import { useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";

interface ResetPasswordScreenProps {
  token: string;
  onDone: (accessToken: string) => void;
  onRequestNewLink: () => void;
}

export default function ResetPasswordScreen({ token, onDone, onRequestNewLink }: ResetPasswordScreenProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);

  async function handleSubmit() {
    if (!password || password.length < 8) {
      setStatus("Password must be at least 8 characters.");
      setIsError(true);
      return;
    }
    if (password !== confirm) {
      setStatus("Passwords don't match.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setStatus("");
    setIsError(false);
    try {
      const data = await api.resetPassword(token, password);
      onDone(data.access_token);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      setStatus(message);
      setIsError(true);
      if (/invalid|expired/i.test(message)) setExpired(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="office-auth-wrap" id="screen-reset-password">
      <OfficeBackdrop />

      <div className="office-card-wrap">
        <div className="office-room-plate">Interview Room 1</div>

        <div className="office-card">
          <div className="office-wordmark">
            NEXUS<span className="office-mark" />
          </div>

          {!expired ? (
            <>
              <div className="office-title">Set a new password</div>
              <div className="office-sub">Choose a new password for your account.</div>

              <div className="office-field">
                <label htmlFor="newPassword">New password</label>
                <input
                  type="password"
                  id="newPassword"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="office-field">
                <label htmlFor="confirmPassword">Confirm password</label>
                <input
                  type="password"
                  id="confirmPassword"
                  placeholder="••••••••"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSubmit();
                  }}
                />
              </div>

              <button className="office-btn-primary" disabled={busy} onClick={handleSubmit}>
                {busy ? "Saving…" : "Reset password"}
              </button>
              <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
            </>
          ) : (
            <>
              <div className="office-title">That link&apos;s expired</div>
              <div className="office-sub">Reset links only last 30 minutes — request a fresh one.</div>
              <button className="office-btn-primary" onClick={onRequestNewLink}>
                Request a new link
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
