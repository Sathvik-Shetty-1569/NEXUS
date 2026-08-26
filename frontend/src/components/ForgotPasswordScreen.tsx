"use client";

import { useState } from "react";
import * as api from "@/lib/api";
import OfficeBackdrop from "./OfficeBackdrop";

interface ForgotPasswordScreenProps {
  onBack: () => void;
}

export default function ForgotPasswordScreen({ onBack }: ForgotPasswordScreenProps) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSend() {
    if (!email.trim()) {
      setStatus("Enter the email on your account.");
      setIsError(true);
      return;
    }
    setBusy(true);
    setStatus("");
    setIsError(false);
    try {
      await api.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Something went wrong.");
      setIsError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="office-auth-wrap" id="screen-forgot-password">
      <OfficeBackdrop />

      <div className="office-card-wrap">
        <div className="office-room-plate">Interview Room 1</div>

        <div className="office-card">
          <div className="office-wordmark">
            NEXUS<span className="office-mark" />
          </div>

          {!sent ? (
            <>
              <div className="office-title">Let&apos;s get you a new badge</div>
              <div className="office-sub">
                Tell us the email on file and we&apos;ll send you a link to reset your password.
              </div>

              <div className="office-field">
                <label htmlFor="forgotEmail">Email</label>
                <input
                  type="email"
                  id="forgotEmail"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSend();
                  }}
                />
              </div>

              <button className="office-btn-primary" disabled={busy} onClick={handleSend}>
                {busy ? "Sending…" : "Send reset link"}
              </button>
              <button className="office-btn-secondary" onClick={onBack}>
                Back to sign in
              </button>
              <div className={`office-status ${status ? "visible" : ""} ${isError ? "error" : ""}`}>{status}</div>
            </>
          ) : (
            <>
              <div className="office-title">Check your inbox</div>
              <div className="office-sub">
                If <strong>{email.trim()}</strong> has an account with us, a reset link is on its way — it expires
                in 30 minutes.
              </div>

              <button className="office-btn-primary" onClick={onBack}>
                Back to sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
