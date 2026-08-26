"use client";

// ---- Wiring notes ----
//
// interview.riv's "office" artboard is the full scene (desk, window,
// bookshelf, interviewer) -- it nests the same character rig one level
// deeper than the standalone "character" artboard used to use:
//   root
//     \- indexnum: ViewModel   <- yes, the *ViewModel* is named "indexnum",
//        \- mouth: ViewModel      not the number -- confirmed live via
//           \- indexnum: number   rive.viewModelInstance the same way
//                                 WaitingRoomVM/CharacterVM were.
// (The flat "character" artboard's path was CharacterVM.mouth.indexnum --
// one level shallower. "office" just wraps that same rig in an outer VM.)
// mouth.indexnum is 1-9, see lib/visemeMap.ts for what each value means
// and why the range is 1-9 and not 0-8.
//
// Playback: audioBase64/visemes come from the backend TTS step (either
// Azure Speech SDK's native viseme_received timeline, or ElevenLabs'
// per-character timestamps run through a spelling heuristic -- both
// mapped server-side into the same 1-9 mouth_index, see
// app/services/mouth_shapes.py). We play the audio via a plain <audio>
// element and run a rAF loop keyed off audio.currentTime to look up the
// active viseme and write it straight to the ViewModelInstance number --
// no classic stateMachineInputs involved, consistent with the rest of the
// avatar code in this app.

import { useEffect, useRef, useState } from "react";
import { useRive, Layout, Fit, Alignment } from "@rive-app/react-canvas";
import type { VisemeEvent } from "@/lib/types";
import { clampRivMouthIndex, RIV_MOUTH_INDEX } from "@/lib/visemeMap";

const RIVE_SRC = `/interview.riv?v=${process.env.NEXT_PUBLIC_ASSET_VERSION}`;
const STATE_MACHINE_NAME = "State Machine 1";

interface LipSyncAvatarProps {
  /** Base64-encoded audio (mp3) for the current question, or null/undefined
   *  if TTS wasn't available -- the avatar just sits at rest. */
  audioBase64?: string | null;
  /** Viseme timeline for audioBase64, in the same order the audio needs it. */
  visemes?: VisemeEvent[];
  /** Called once playback finishes (or immediately if there's no audio). */
  onPlaybackEnd?: () => void;
}

export default function LipSyncAvatar({ audioBase64, visemes, onPlaybackEnd }: LipSyncAvatarProps) {
  const [loadFailed, setLoadFailed] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastIndexRef = useRef<number>(RIV_MOUTH_INDEX.Rest);
  const onPlaybackEndRef = useRef(onPlaybackEnd);
  useEffect(() => {
    onPlaybackEndRef.current = onPlaybackEnd;
  }, [onPlaybackEnd]);

  const { rive, RiveComponent } = useRive({
    src: RIVE_SRC,
    artboard: "office",
    stateMachines: STATE_MACHINE_NAME,
    autoplay: true,
    autoBind: true,
    layout: new Layout({ fit: Fit.Cover, alignment: Alignment.Center }),
    onLoad: () => console.log("[LipSyncAvatar] interview.riv (office) loaded OK"),
    onLoadError: (e) => {
      console.error("[LipSyncAvatar] failed to load", RIVE_SRC, e);
      setLoadFailed(true);
    },
  });

  function setMouth(index: number) {
    const mouthNum = rive?.viewModelInstance?.viewModel("indexnum")?.viewModel("mouth")?.number("indexnum");
    if (!mouthNum) return;
    const clamped = clampRivMouthIndex(index);
    lastIndexRef.current = clamped;
    mouthNum.value = clamped;
  }

  // Reset to rest whenever the avatar (re)loads, so it never sits mid-word
  // on a fresh mount.
  useEffect(() => {
    if (!rive) return;
    setMouth(RIV_MOUTH_INDEX.Rest);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rive]);

  useEffect(() => {
    const stopLoop = () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    if (!rive || !audioBase64) {
      setMouth(RIV_MOUTH_INDEX.Rest);
      onPlaybackEndRef.current?.();
      return;
    }

    const sortedVisemes = [...(visemes ?? [])].sort((a, b) => a.offset_ms - b.offset_ms);
    const audio = new Audio(`data:audio/mpeg;base64,${audioBase64}`);
    audioRef.current = audio;

    function currentVisemeIndex(nowMs: number): number {
      // Visemes are sorted by offset -- walk backward for the last one
      // whose offset has passed. These arrays are a few dozen entries at
      // most (one question's worth of speech), so linear scan is fine.
      let riv: number = RIV_MOUTH_INDEX.Rest;
      for (const v of sortedVisemes) {
        if (v.offset_ms > nowMs) break;
        riv = clampRivMouthIndex(v.mouth_index);
      }
      return riv;
    }

    function tick() {
      if (!audio.paused && !audio.ended) {
        const nowMs = audio.currentTime * 1000;
        const next = currentVisemeIndex(nowMs);
        if (next !== lastIndexRef.current) setMouth(next);
        rafRef.current = requestAnimationFrame(tick);
      }
    }

    const handlePlay = () => {
      rafRef.current = requestAnimationFrame(tick);
    };
    const handleEnd = () => {
      stopLoop();
      setMouth(RIV_MOUTH_INDEX.Rest);
      onPlaybackEndRef.current?.();
    };

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("ended", handleEnd);
    audio.addEventListener("pause", stopLoop);

    audio.play().catch((e) => {
      // Autoplay can be blocked by browser policy if this fires outside a
      // user gesture -- fail quietly to rest rather than throwing.
      console.warn("[LipSyncAvatar] audio.play() blocked", e);
      handleEnd();
    });

    return () => {
      stopLoop();
      audio.pause();
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("ended", handleEnd);
      audio.removeEventListener("pause", stopLoop);
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rive, audioBase64, visemes]);

  return (
    <div className="office-stage">
      <RiveComponent />
      {loadFailed && (
        <div className="avatar-fallback">
          Failed to load /interview.riv — check it&apos;s in frontend/public/
        </div>
      )}
    </div>
  );
}
