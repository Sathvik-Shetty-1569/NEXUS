"use client";

import { useEffect, useRef, useState } from "react";
import Topbar from "@/components/Topbar";
import WaitingRoomScene from "@/components/WaitingRoomScene";
import SignUpFlow from "@/components/SignUpFlow";
import AuthScreen from "@/components/AuthScreen";
import ForgotPasswordScreen from "@/components/ForgotPasswordScreen";
import ResetPasswordScreen from "@/components/ResetPasswordScreen";
import SetupScreen from "@/components/SetupScreen";
import InterviewScreen from "@/components/InterviewScreen";
import ReportScreen from "@/components/ReportScreen";
import HistoryScreen from "@/components/HistoryScreen";
import LobbyOverlay from "@/components/LobbyOverlay";
import * as api from "@/lib/api";
import { initAudioUnlock, startMusic, pauseMusic, playTransitionSfx } from "@/lib/gameAudio";
import type {
  Difficulty,
  Gender,
  Me,
  ReportResponse,
  StartInterviewResponse,
} from "@/lib/types";

type Screen =
  | "loading"
  | "waitingroom"
  | "signup"
  | "login"
  | "forgot-password"
  | "reset-password"
  | "setup"
  | "interview"
  | "report"
  | "history";

const INCOMPLETE_ACCOUNT_NOTICE =
  "That account is missing some details — sign up again to finish setting it up.";

type AuthFlow = "signup" | "login" | null;

interface InterviewSession {
  threadId: string;
  initial: StartInterviewResponse;
  topicMeta: string;
}

interface ReportState {
  report: string;
  verdict: string | null;
}

interface HeroData {
  name: string | null;
  gender: Gender | null;
}

type GoogleRedirect =
  | { kind: "token"; token: string; flow: AuthFlow }
  | { kind: "error"; error: string; flow: AuthFlow };

/**
 * Google's redirect carries either:
 *
 * #token=...&flow=signup|login
 *
 * or:
 *
 * #error=no_account&flow=signup
 * #error=account_exists&flow=login
 *
 * The flow is set by the backend based on the authentication flow.
 */
function checkGoogleRedirect(): GoogleRedirect | null {
  const hash = window.location.hash;
  if (!hash) return null;

  // Anchored on a leading # or & so this can't accidentally match
  // #reset_token=... (the password-reset redirect, checked separately by
  // checkResetTokenRedirect below) -- "reset_token=" contains "token=" as a
  // substring, so an unanchored /token=/ would misfire on it.
  const tokenMatch = hash.match(/(?:^|[#&])token=([^&]+)/);
  const errorMatch = hash.match(/(?:^|[#&])error=([^&]+)/);

  if (!tokenMatch && !errorMatch) return null;

  const flowMatch = hash.match(/flow=([^&]+)/);

  const flow =
    flowMatch &&
    (flowMatch[1] === "signup" || flowMatch[1] === "login")
      ? (flowMatch[1] as AuthFlow)
      : null;

  // Remove the token/error/hash from the browser URL.
  history.replaceState(null, "", window.location.pathname);

  if (tokenMatch) {
    return {
      kind: "token",
      token: decodeURIComponent(tokenMatch[1]),
      flow,
    };
  }

  return {
    kind: "error",
    error: decodeURIComponent(errorMatch![1]),
    flow,
  };
}

/**
 * The forgot-password email links back to #reset_token=... -- checked and
 * consumed (hash cleared) separately from checkGoogleRedirect above, before
 * it, since it's a distinct entry point that doesn't depend on any existing
 * session.
 */
function checkResetTokenRedirect(): string | null {
  const hash = window.location.hash;
  if (!hash) return null;

  const match = hash.match(/(?:^|[#&])reset_token=([^&]+)/);
  if (!match) return null;

  history.replaceState(null, "", window.location.pathname);
  return decodeURIComponent(match[1]);
}

export default function Home() {
  const [screen, setScreenRaw] = useState<Screen>("loading");
  const [meta, setMeta] = useState("interview console");

  const [session, setSession] = useState<InterviewSession | null>(null);

  const [report, setReport] = useState<ReportState>({
    report: "",
    verdict: null,
  });

  const [heroData, setHeroData] = useState<HeroData>({
    name: null,
    gender: null,
  });

  const [playHeroEntry, setPlayHeroEntry] = useState(false);
  const [authFlow, setAuthFlow] = useState<AuthFlow>(null);
  // True when landing on the lobby already known (post-interview,
  // post-history) rather than via a fresh signup/login -- see
  // WaitingRoomScene's skipEntryPop prop.
  const [skipHeroPop, setSkipHeroPop] = useState(false);
  // Bumped on logout to force WaitingRoomScene to fully remount even
  // though `screen` is already "waitingroom" (React bails on a same-value
  // setState, so without this the old Rive instance -- still mid or past
  // hero-entry -- would just keep sitting there instead of resetting to
  // the plain pre-auth lobby).
  const [lobbyKey, setLobbyKey] = useState(0);

  // Message shown when Google authentication fails.
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Token from a #reset_token=... email link, held until ResetPasswordScreen
  // consumes it.
  const [resetToken, setResetToken] = useState<string | null>(null);

  // Resolving the Google redirect / existing session is a one-time, side-
  // effecting operation (it consumes the URL hash and reads a token) --
  // guard against React StrictMode's dev-only double-invoke, which would
  // otherwise race two copies of this against each other.
  const didInit = useRef(false);

  useEffect(() => {
    if (didInit.current) return;
    didInit.current = true;

    (async () => {
      const pendingResetToken = checkResetTokenRedirect();
      if (pendingResetToken) {
        setResetToken(pendingResetToken);
        navigateTo("reset-password");
        return;
      }

      const redirect = checkGoogleRedirect();

      // Google authentication succeeded.
      if (redirect?.kind === "token") {
        api.setToken(redirect.token);
        await enterAfterAuth(redirect.flow);
        return;
      }

      // Google authentication returned an error.
      if (redirect?.kind === "error") {
        if (redirect.error === "no_account") {
          setAuthNotice(
            "No account found for that Google login — sign up first."
          );
          navigateTo("signup");
        } else if (redirect.error === "account_exists") {
          setAuthNotice(
            "You already have an account — log in instead."
          );
          navigateTo("login");
        } else {
          setAuthNotice(
            "Google sign-in failed — please try again."
          );
          navigateTo("waitingroom");
        }

        return;
      }

      // No Google redirect. Check for an existing login token.
      const token = api.getToken();

      if (!token) {
        navigateTo("waitingroom");
        return;
      }

      try {
        const me = await api.getMe();

        if (me.gender) {
          // Resuming a session (e.g. a page reload) is treated the same as
          // a live login -- go through the rive page's hero-entry first,
          // same click.ialreadyhasaccount + click.gender flow, rather than
          // dropping straight into the interview console.
          enterWaitingRoomWithHero(me, "login");
        } else {
          // Incomplete account (no gender on file) -- decline rather than
          // let them into the rive scene, which needs a gender to drive
          // the hero-entry transition. Send them to finish signing up.
          api.clearToken();
          setAuthNotice(INCOMPLETE_ACCOUNT_NOTICE);
          navigateTo("signup");
        }
      } catch {
        api.clearToken();
        navigateTo("waitingroom");
      }
    })();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Background music: arms the autoplay-policy unlock once, then tracks
  // screen changes -- silent on "interview" (the candidate needs to hear
  // the interviewer, not a chiptune loop under them), silent on "report"
  // too (see gameAudio.ts's screen-mapping comment: it only resumes once
  // back on "waitingroom", not the moment the interview ends), playing on
  // every other screen.
  useEffect(() => {
    initAudioUnlock();
  }, []);

  useEffect(() => {
    if (screen === "interview") {
      pauseMusic();
    } else if (screen === "waitingroom") {
      startMusic();
    }
  }, [screen]);

  // The transition blip on every screen change -- login, register, back to
  // the lobby, into the interview, all of it. This used to be a useEffect
  // keyed on `screen`, which only runs AFTER React commits the new screen
  // -- audibly late, firing once the new screen was already visible
  // instead of right as the user acts. navigateTo() is used everywhere
  // instead of calling setScreenRaw directly, so the SFX fires
  // synchronously at the exact moment of the action, before the state
  // update/re-render even happens -- and no future screen transition can
  // forget to include it.
  function navigateTo(next: Screen) {
    playTransitionSfx();
    setScreenRaw(next);
  }

  function enterWaitingRoomWithHero(me: Me, flow: AuthFlow, skipPop = false) {
    setMeta(me.name || me.email);
    setHeroData({
      name: me.name,
      gender: me.gender,
    });

    setAuthFlow(flow);
    setSkipHeroPop(skipPop);
    setPlayHeroEntry(true);
    navigateTo("waitingroom");
  }

  async function enterAfterAuth(flow: AuthFlow) {
    try {
      const me = await api.getMe();

      if (me.gender) {
        enterWaitingRoomWithHero(me, flow);
      } else {
        // Incomplete account (no gender on file) -- a real signup always
        // captures gender, so this only happens for a login against an
        // old/broken account. Decline rather than let them into the rive
        // scene with nothing to drive the hero-entry transition.
        api.clearToken();
        setAuthNotice(INCOMPLETE_ACCOUNT_NOTICE);
        navigateTo("signup");
      }
    } catch {
      api.clearToken();
      navigateTo("waitingroom");
    }
  }

  function handleSignupAuthenticated(token: string) {
    setAuthNotice(null);
    api.setToken(token);
    enterAfterAuth("signup");
  }

  function handleLoginAuthenticated(token: string) {
    setAuthNotice(null);
    api.setToken(token);
    enterAfterAuth("login");
  }

  function handlePasswordReset(token: string) {
    setResetToken(null);
    handleLoginAuthenticated(token);
  }

  function handleHeroEntryDone() {
    setPlayHeroEntry(false);
    setAuthFlow(null);
    navigateTo("setup");
  }

  function handleStarted(
    res: StartInterviewResponse,
    role: string,
    company: string,
    difficulty: Difficulty
  ) {
    const label = `${role} @ ${company} · ${difficulty}`;

    setSession({
      threadId: res.thread_id,
      initial: res,
      topicMeta: label,
    });

    setMeta(label);
    navigateTo("interview");
  }

  function handleComplete(res: ReportResponse) {
    setReport({
      report: res.report || "",
      verdict: res.verdict,
    });

    navigateTo("report");
  }

  function handleRestart() {
    setSession(null);

    setReport({
      report: "",
      verdict: null,
    });

    // Back to the lobby with the hero already known, not straight into a
    // new case file -- same hero-entry mechanism used right after login
    // (see enterWaitingRoomWithHero), reusing heroData already held from
    // the original sign-in rather than re-fetching /auth/me. skipPop=true
    // -- already-known hero, skip the pop-in (see skipEntryPop on
    // WaitingRoomScene; currently blocked on that .riv file's own
    // transition wiring, see CLAUDE.md).
    enterWaitingRoomWithHero(
      { id: "", email: "", name: heroData.name, gender: heroData.gender },
      "login",
      true
    );
  }

  function handleLogout() {
    api.clearToken();
    setSession(null);
    setReport({ report: "", verdict: null });
    setHeroData({ name: null, gender: null });
    setPlayHeroEntry(false);
    setAuthFlow(null);
    setSkipHeroPop(false);
    setMeta("interview console");
    // Force WaitingRoomScene to fully remount even though `screen` is
    // already "waitingroom" -- see the lobbyKey state comment. Without
    // this the existing Rive instance (already past the initial buttons)
    // just keeps sitting where it was; a fresh instance's VM defaults to
    // signup/ialreadyhasaccount/skipstate all false, showing the plain
    // pre-auth lobby.
    setLobbyKey((k) => k + 1);
    navigateTo("waitingroom");
  }

  /*
   * Waiting room
   */
  if (screen === "waitingroom") {
    return (
      <>
        {authNotice && (
          <div
            style={{
              position: "fixed",
              top: "20px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 9999,
              padding: "12px 18px",
              borderRadius: "8px",
              background: "#fff",
              color: "#111",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)",
              maxWidth: "90%",
              textAlign: "center",
            }}
          >
            {authNotice}
          </div>
        )}

        <WaitingRoomScene
          key={lobbyKey}
          onRequestSignup={() => {
            setAuthNotice(null);
            navigateTo("signup");
          }}
          onRequestLogin={() => {
            setAuthNotice(null);
            navigateTo("login");
          }}
          playHeroEntry={playHeroEntry}
          authFlow={authFlow}
          heroGender={heroData.gender}
          heroName={heroData.name}
          onHeroEntryDone={handleHeroEntryDone}
          skipEntryPop={skipHeroPop}
        />

        {/* Already authenticated (mid or at the end of hero-entry) -- offer
            a way out besides "start a new interview": logout, and a look
            at your record so far. */}
        {playHeroEntry && (
          <LobbyOverlay onViewHistory={() => navigateTo("history")} onLogout={handleLogout} />
        )}
      </>
    );
  }

  /*
   * Signup screen
   */
  if (screen === "signup") {
    return (
      <>
        {authNotice && (
          <div
            style={{
              position: "fixed",
              top: "20px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 9999,
              padding: "12px 18px",
              borderRadius: "8px",
              background: "#fff",
              color: "#111",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)",
              maxWidth: "90%",
              textAlign: "center",
            }}
          >
            {authNotice}
          </div>
        )}

        <SignUpFlow
          onAuthenticated={handleSignupAuthenticated}
          onBack={() => {
            setAuthNotice(null);
            navigateTo("waitingroom");
          }}
        />
      </>
    );
  }

  /*
   * Login screen
   */
  if (screen === "login") {
    return (
      <>
        {authNotice && (
          <div
            style={{
              position: "fixed",
              top: "20px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 9999,
              padding: "12px 18px",
              borderRadius: "8px",
              background: "#fff",
              color: "#111",
              boxShadow: "0 4px 20px rgba(0, 0, 0, 0.15)",
              maxWidth: "90%",
              textAlign: "center",
            }}
          >
            {authNotice}
          </div>
        )}

        <AuthScreen
          onAuthenticated={handleLoginAuthenticated}
          onBack={() => {
            setAuthNotice(null);
            navigateTo("waitingroom");
          }}
          onForgotPassword={() => navigateTo("forgot-password")}
        />
      </>
    );
  }

  /*
   * Forgot-password screen
   */
  if (screen === "forgot-password") {
    return <ForgotPasswordScreen onBack={() => navigateTo("login")} />;
  }

  /*
   * Reset-password screen -- landed on via the #reset_token=... link from
   * the forgot-password email.
   */
  if (screen === "reset-password" && resetToken) {
    return (
      <ResetPasswordScreen
        token={resetToken}
        onDone={handlePasswordReset}
        onRequestNewLink={() => {
          setResetToken(null);
          navigateTo("forgot-password");
        }}
      />
    );
  }

  /*
   * Setup screen -- still full-bleed office storytelling, no ledger
   * console/Topbar chrome, same as the waiting room / auth screens.
   */
  if (screen === "setup") {
    return <SetupScreen onStarted={handleStarted} />;
  }

  /*
   * Interview screen -- full-bleed office scene (the Rive avatar covers
   * the entire viewport), no ledger console/Topbar chrome, same reasoning
   * as the waiting room / auth / setup screens above.
   */
  if (screen === "interview" && session) {
    return (
      <InterviewScreen
        threadId={session.threadId}
        initial={session.initial}
        topicMeta={session.topicMeta}
        onComplete={handleComplete}
      />
    );
  }

  /*
   * Report screen -- the storytelling verdict reveal, also full-bleed.
   */
  if (screen === "report") {
    return (
      <ReportScreen
        report={report.report}
        verdict={report.verdict}
        onRestart={handleRestart}
      />
    );
  }

  /*
   * History screen -- the candidate's own past interviews. Reached only
   * from the lobby overlay, so always returns to the lobby (with the hero
   * still known) rather than anywhere else.
   */
  if (screen === "history") {
    return (
      <HistoryScreen
        onBack={() =>
          enterWaitingRoomWithHero(
            { id: "", email: "", name: heroData.name, gender: heroData.gender },
            "login",
            true
          )
        }
      />
    );
  }

  /*
   * Fallback: only reachable while the initial auth/session check
   * (screen === "loading") is still in flight.
   */
  return (
    <div className="console">
      <Topbar meta={meta} />
    </div>
  );
}