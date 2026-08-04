"use client";

import { useEffect, useState } from "react";
import Topbar from "@/components/Topbar";
import AuthScreen from "@/components/AuthScreen";
import SetupScreen from "@/components/SetupScreen";
import InterviewScreen from "@/components/InterviewScreen";
import ReportScreen from "@/components/ReportScreen";
import * as api from "@/lib/api";
import type { Difficulty, ReportResponse, StartInterviewResponse } from "@/lib/types";

type Screen = "loading" | "auth" | "setup" | "interview" | "report";

interface InterviewSession {
  threadId: string;
  initial: StartInterviewResponse;
  totalQ: number;
  topicMeta: string;
}

function checkGoogleRedirect(): string | null {
  const match = window.location.hash.match(/token=([^&]+)/);
  if (match) {
    const token = decodeURIComponent(match[1]);
    history.replaceState(null, "", window.location.pathname);
    return token;
  }
  return null;
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("loading");
  const [meta, setMeta] = useState("interview console");
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [report, setReport] = useState<string>("");

  useEffect(() => {
    (async () => {
      const redirectToken = checkGoogleRedirect();
      if (redirectToken) api.setToken(redirectToken);

      const token = api.getToken();
      if (!token) {
        setScreen("auth");
        return;
      }
      try {
        const me = await api.getMe();
        setMeta(me.email);
        setScreen("setup");
      } catch {
        api.clearToken();
        setScreen("auth");
      }
    })();
  }, []);

  function handleAuthenticated(token: string) {
    api.setToken(token);
    setScreen("setup");
  }

  function handleStarted(res: StartInterviewResponse, topic: string, difficulty: Difficulty, totalQ: number) {
    setSession({ threadId: res.thread_id, initial: res, totalQ, topicMeta: `${topic} · ${difficulty}` });
    setMeta(`${topic} · ${difficulty}`);
    setScreen("interview");
  }

  function handleComplete(res: ReportResponse) {
    setReport(res.report || "");
    setScreen("report");
  }

  function handleRestart() {
    setSession(null);
    setReport("");
    setMeta("interview console");
    setScreen("setup");
  }

  if (screen === "auth") {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="console">
      <Topbar meta={meta} />

      {screen === "setup" && <SetupScreen onStarted={handleStarted} />}
      {screen === "interview" && session && (
        <InterviewScreen
          threadId={session.threadId}
          initial={session.initial}
          totalQ={session.totalQ}
          topicMeta={session.topicMeta}
          onComplete={handleComplete}
        />
      )}
      {screen === "report" && <ReportScreen report={report} onRestart={handleRestart} />}
    </div>
  );
}
