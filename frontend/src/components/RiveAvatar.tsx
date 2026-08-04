"use client";

import { useEffect, useState } from "react";
import { useRive, useStateMachineInput, Layout, Fit, Alignment } from "@rive-app/react-canvas";
import type { AvatarState } from "@/lib/types";

// ---- Wiring notes ----
// 1. Export your .riv file from the Rive editor (needs the Cadet/student
//    plan) and drop it at: public/nexus_interview.riv
// 2. STATE_MACHINE_NAME must match the state machine name in your Rive
//    file exactly (visible in the Rive editor's State Machine panel --
//    from your screenshots this looked like "State Machine 1" by default,
//    rename it there or update the constant below to match).
// 3. AVATAR_INPUT is a single Number or Enum input on that state machine
//    that this component drives. If you built separate boolean triggers
//    instead (e.g. "isListening", "isThinking"), swap the single
//    useStateMachineInput call below for one per trigger and fire them
//    inside the effect based on `state`.
const RIVE_SRC = "/nexus_interview.riv";
const STATE_MACHINE_NAME = "State Machine 1";
const AVATAR_INPUT = "avatarState";

// Maps our app-level avatar state to numeric values for a Rive Number
// input. Adjust these to match however you set up the input's states in
// the Rive editor (e.g. via a blend state or 1D blend graph).
const STATE_TO_NUMBER: Record<AvatarState, number> = {
  idle: 0,
  listening: 1,
  thinking: 2,
  happy: 3,
  concerned: 4,
};

interface RiveAvatarProps {
  state: AvatarState;
}

export default function RiveAvatar({ state }: RiveAvatarProps) {
  const [loadFailed, setLoadFailed] = useState(false);

  const { rive, RiveComponent } = useRive({
    src: RIVE_SRC,
    stateMachines: STATE_MACHINE_NAME,
    autoplay: true,
    layout: new Layout({ fit: Fit.Cover, alignment: Alignment.Center }),
    onLoadError: () => setLoadFailed(true),
  });

  const avatarInput = useStateMachineInput(rive, STATE_MACHINE_NAME, AVATAR_INPUT);

  useEffect(() => {
    if (avatarInput) {
      avatarInput.value = STATE_TO_NUMBER[state];
    }
  }, [avatarInput, state]);

  return (
    <div className="avatar-frame">
      <RiveComponent />
      {loadFailed && (
        <div className="avatar-fallback">
          Waiting on nexus_interview.riv —<br />
          drop your exported file into /public
        </div>
      )}
    </div>
  );
}
