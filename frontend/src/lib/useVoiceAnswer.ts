"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceStatus = "idle" | "listening" | "review" | "unsupported";

/**
 * Wraps the Web Speech API's SpeechRecognition for capturing a spoken
 * interview answer. There's no cross-browser speech-to-text standard --
 * `status` surfaces "unsupported" for callers to fall back on (see
 * InterviewScreen's typed fallback input), for two distinct reasons:
 *
 * 1. The constructor genuinely doesn't exist (Firefox, Safari).
 * 2. It exists but every attempt fails with a "network" error (see
 *    NETWORK_ERROR_LIMIT below) -- this is the Chromium-family browsers
 *    that ship without the Google API key SpeechRecognition needs to
 *    reach Google's cloud speech backend. Brave is the common case:
 *    strips that key deliberately for privacy, so it always fails this
 *    way regardless of actual internet connectivity -- confirmed live
 *    against a real Brave instance while building this, where it errored
 *    "network" on literally every start() while a plain fetch() to
 *    google.com succeeded fine in the same tab. There's no in-browser
 *    fix for this; Chrome/Edge (official builds) work.
 *
 * `continuous: true` + `interimResults: true` means onresult keeps firing
 * as the candidate talks, through natural pauses, rather than stopping at
 * the first bit of silence. That said, on browsers where it *does* work,
 * Chrome ends the recognition session on its own well before `continuous`
 * would suggest -- anywhere from a few seconds to under a minute, even
 * mid-sentence, regardless of `continuous` (long-standing Chromium
 * behavior, not a bug in this code -- searching "chrome speech
 * recognition stops after a few seconds" turns up the same report going
 * back years). The fix everyone converges on is the same one used here:
 * treat "the user hasn't tapped stop" as the actual intent, and silently
 * restart recognition from onend when it wasn't the user who ended it.
 */
function getRecognitionCtor(): SpeechRecognitionConstructor | undefined {
  if (typeof window === "undefined") return undefined;
  return window.SpeechRecognition || window.webkitSpeechRecognition;
}

// Errors that mean "don't bother retrying, ever" for this attempt.
const FATAL_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture"]);

const FATAL_ERROR_MESSAGE: Record<string, string> = {
  "not-allowed": "Microphone access was blocked -- allow it in the browser's site settings and try again.",
  "service-not-allowed": "Microphone access was blocked -- allow it in the browser's site settings and try again.",
  "audio-capture": "No microphone found.",
};

// How many consecutive "network" errors (with zero speech ever
// recognized) before giving up and treating this browser as unsupported,
// rather than restarting forever. A couple of retries tolerates a
// genuinely brief network blip; anything past that is the
// no-API-key-in-this-browser case, where retrying is pointless -- it
// fails again in well under a second, every time.
const NETWORK_ERROR_LIMIT = 3;

const NETWORK_UNSUPPORTED_MESSAGE =
  "Voice input isn't available in this browser (can't reach the speech recognition service) -- this happens on Brave and some other Chromium-based browsers that block it by default. Try Chrome or Edge, or type your answer below.";

export function useVoiceAnswer() {
  // Always starts "idle", even on browsers without SpeechRecognition --
  // deliberately NOT computed via a lazy useState initializer that checks
  // `window` here. This is a static export: the server-rendered HTML is
  // built with no `window` at all, but the client's very first render
  // (before hydration finishes) already has `window` available, so a
  // lazy initializer branching on it renders different markup than the
  // server did -- a hydration mismatch. React then discards and remounts
  // the whole tree, tearing down and recreating the SpeechRecognition
  // instance created below. If that remount happens to land right as the
  // user taps the mic, recognition gets killed moments after starting --
  // this was an actual observed cause of "the mic turns off right after I
  // tap it," separate from the network-error case above. The real
  // feature check has to happen post-mount, in the effect.
  const [status, setStatus] = useState<VoiceStatus>("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const finalTranscriptRef = useRef("");
  // True from start() until the user taps stop (or a fatal error) --
  // distinguishes "Chrome silently ended this on its own, restart it" from
  // "the user is actually done talking."
  const wantsListeningRef = useRef(false);
  // Consecutive "network" errors since the last successful onresult --
  // reset on any real speech result, since that proves the backend is
  // actually reachable in this browser.
  const networkErrorStreakRef = useRef(0);

  useEffect(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      // Genuine post-mount feature detection, not derived state: whether
      // SpeechRecognition exists can only be known once `window` exists,
      // and it has to run here (not in the initializer above) to avoid
      // the hydration mismatch explained above.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus("unsupported");
      return;
    }

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognitionRef.current = recognition;

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      networkErrorStreakRef.current = 0;
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalTranscriptRef.current = (finalTranscriptRef.current + " " + text).trim();
        } else {
          interim += text;
        }
      }
      setTranscript((finalTranscriptRef.current + " " + interim).trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (FATAL_ERRORS.has(event.error)) {
        wantsListeningRef.current = false;
        setError(FATAL_ERROR_MESSAGE[event.error] ?? "Voice input failed -- try again.");
        setStatus((s) => (s === "listening" ? "review" : s));
        return;
      }

      if (event.error === "network") {
        networkErrorStreakRef.current += 1;
        if (networkErrorStreakRef.current >= NETWORK_ERROR_LIMIT) {
          wantsListeningRef.current = false;
          setError(NETWORK_UNSUPPORTED_MESSAGE);
          setStatus("unsupported");
        }
        return;
      }

      // Other transient errors (no-speech, aborted) fall through to
      // onend, which Chrome always fires right after onerror -- the
      // restart logic lives there so there's one code path instead of two.
    };

    recognition.onend = () => {
      if (wantsListeningRef.current) {
        // Chrome ended the session on its own while the user still wants
        // to be heard -- pick it back up. try/catch guards the rare case
        // where onend fires after start() has already been called again.
        try {
          recognition.start();
        } catch {
          // ignore -- already running
        }
        return;
      }
      setStatus((s) => (s === "listening" ? "review" : s));
    };

    return () => {
      wantsListeningRef.current = false;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.abort();
    };
  }, []);

  const start = useCallback(() => {
    if (!recognitionRef.current) return;
    finalTranscriptRef.current = "";
    networkErrorStreakRef.current = 0;
    setTranscript("");
    setError(null);
    wantsListeningRef.current = true;
    setStatus("listening");
    recognitionRef.current.start();
  }, []);

  const stop = useCallback(() => {
    wantsListeningRef.current = false;
    recognitionRef.current?.stop();
  }, []);

  const reset = useCallback(() => {
    wantsListeningRef.current = false;
    finalTranscriptRef.current = "";
    networkErrorStreakRef.current = 0;
    setTranscript("");
    setError(null);
    // Once a browser has proven it can't reach the speech backend,
    // "unsupported" is a durable fact about this browser, not per-question
    // state -- staying unsupported across reset() (called on every "next
    // question") skips repeating the same 3-strike failure on every single
    // question instead of just falling back once.
    setStatus((s) => (s === "unsupported" ? "unsupported" : "idle"));
  }, []);

  return { status, transcript, error, start, stop, reset, setTranscript };
}
