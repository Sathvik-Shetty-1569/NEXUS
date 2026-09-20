"use client";

// ---- Wiring notes ----
//
// All confirmed directly against the loaded file's rive.contents /
// viewModelInstance structure -- not guessed from the binary.
//
//   WaitingRoomVM (top-level instance)
//   |- candidatename: string
//   \- click: ViewModel (nested)
//      |- gender: number        (0 = female, 1 = male)
//      |- getstarted: boolean   <- true when the in-canvas "GET STARTED"
//      |                           button is pressed (confirmed by
//      |                           instrumenting rive.on(EventType.*) live
//      |                           and watching it fire on click)
//      |- ialreadyhasaccount: boolean  <- true when "Already have an
//      |                                  account" is pressed
//      \- signup: boolean       <- true when "Sign Up" is pressed
//
// click.signup (or click.ialreadyhasaccount) driving to true plays:
//   - HeroEntry's separate "Hero_entry" state machine (hero_poping /
//     heroine_poping, gated on click.gender)
//   - WaitingRoom's own "State Machine 1", but only as far as
//     "get_started_appearing" -- it holds there showing the "GET STARTED"
//     button and does NOT continue on its own. Advancing past it into
//     get_started_disappearing -> calling_name -> walking requires
//     click.getstarted to be set true (see the listener below).
// There is no dedicated trigger input anywhere in this file -- everything
// is plain VM booleans. So resuming the flow after auth just means
// setting the SAME boolean (signup or ialreadyhasaccount, whichever the
// user originally pressed) back to true on a freshly-mounted instance --
// no nested inputs, no artboard rewiring needed.
//
// Every auth path -- email or Google -- fully remounts this component
// (new Rive instance, VM reset to defaults) by the time auth resolves:
// email because page.tsx swaps screens (unmount/remount), Google because
// it's a real page navigation. That's why `authFlow` is threaded in from
// page.tsx: it's the only way this fresh instance knows which boolean to
// re-set.
//
// The walking timeline has no Rive Event and never fires
// EventType.Stop/StateChange at its end (confirmed live) -- it settles on
// a held black frame and just sits there. So WALK_OFF_DURATION_MS below is
// a measured duration, not a guess -- see the constant's comment.

import { useEffect, useState } from "react";
import { useRive, Layout, Fit, Alignment } from "@rive-app/react-canvas";
import type { Gender } from "@/lib/types";

// Query string forces a re-fetch on every build (see next.config.ts) --
// otherwise the browser can keep serving a stale cached .riv file across
// edits, since a plain static path has no content hash to bust the cache.
const RIVE_SRC = `/waiting_room.riv?v=${process.env.NEXT_PUBLIC_ASSET_VERSION}`;
const STATE_MACHINE_NAME = "State Machine 1";

const GENDER_TO_NUMBER: Record<Gender, number> = { female: 0, male: 1 };

// get_started_disappearing -> calling_name -> walking has no Rive Event or
// Stop at the end (the walking animation settles on a held black frame and
// the state machine never reports another statechange/stop -- confirmed by
// instrumenting rive.on(EventType.StateChange/Stop) directly: calling_name
// starts immediately, walking starts ~2.7s later, and the scene is fully
// faded to black and static by ~6.2s after the click, with nothing further
// for 15+s of observation). So this is a measured duration, not a guess.
const WALK_OFF_DURATION_MS = 6500;

interface WaitingRoomSceneProps {
  onRequestSignup: () => void;
  onRequestLogin: () => void;
  /** Set true once auth has resolved and you have a gender to hand to Rive. */
  playHeroEntry: boolean;
  /** Which button led to this auth -- determines whether click.signup or
   *  click.ialreadyhasaccount gets set back to true. */
  authFlow: "signup" | "login" | null;
  heroGender: Gender | null;
  heroName: string | null;
  onHeroEntryDone: () => void;
  /** True when returning to the lobby already known (post-interview,
   *  post-history) rather than freshly authenticating -- drives
   *  click.skipstate, which the .riv file (once its own transition is
   *  fixed on the editor side) uses to land straight on "GET STARTED"
   *  seated in the chair, skipping the pop-in entrance played on a real
   *  first login/signup. Defaults to false so nothing changes for the
   *  actual auth paths. */
  skipEntryPop?: boolean;
}

export default function WaitingRoomScene({
  onRequestSignup,
  onRequestLogin,
  playHeroEntry,
  authFlow,
  heroGender,
  heroName,
  onHeroEntryDone,
  skipEntryPop = false,
}: WaitingRoomSceneProps) {
  const [loadFailed, setLoadFailed] = useState(false);

  const { rive, RiveComponent } = useRive({
    src: RIVE_SRC,
    stateMachines: STATE_MACHINE_NAME,
    autoplay: true,
    autoBind: true,
    // Cover, not Contain -- Contain fits the whole artboard inside the
    // canvas without cropping, which letterboxes (empty bars top/bottom or
    // side/side) on any viewport whose aspect ratio doesn't exactly match
    // the artboard's. Cover always fills the canvas, cropping overflow
    // instead -- same choice already made for the interview scene's
    // office artboard in LipSyncAvatar.tsx. See that file's Wiring notes
    // and the "action-safe" guidance in CLAUDE.md for what this means for
    // where content should sit inside the artboard.
    layout: new Layout({ fit: Fit.Cover, alignment: Alignment.BottomCenter }),
    onLoad: () => console.log("[WaitingRoomScene] waiting_room.riv loaded OK"),
    onLoadError: (e) => {
      console.error("[WaitingRoomScene] failed to load", RIVE_SRC, e);
      setLoadFailed(true);
    },
  });

  // Listen for the waiting-room buttons being pressed, and show our React
  // overlay instead of letting Rive continue on its own from here.
  //
  // Guarded on !playHeroEntry: when we're resuming the hero-entry
  // animation after auth, the OTHER effect below programmatically sets
  // this same signup/ialreadyhasaccount boolean back to true to replay
  // the transition. That write fires this same listener indistinguishably
  // from a real click, which would immediately bounce back to the signup/
  // login screen right after landing here. Only real user presses (before
  // any auth has happened) should be listened for.
  //
  // Note: ViewModelInstanceValue.on(callback) returns void, not an
  // unsubscribe function -- you have to call .off(sameCallbackRef) in
  // cleanup, which is why the callbacks are named consts below rather
  // than inline arrow functions.
  useEffect(() => {
    if (!rive || playHeroEntry) return;
    const clickVM = rive.viewModelInstance?.viewModel("click");
    if (!clickVM) return;

    const signup = clickVM.boolean("signup");
    const alreadyHasAccount = clickVM.boolean("ialreadyhasaccount");

    const handleSignup = () => {
      if (signup?.value) onRequestSignup();
    };
    const handleAlreadyHasAccount = () => {
      if (alreadyHasAccount?.value) onRequestLogin();
    };

    signup?.on(handleSignup);
    alreadyHasAccount?.on(handleAlreadyHasAccount);

    return () => {
      signup?.off(handleSignup);
      alreadyHasAccount?.off(handleAlreadyHasAccount);
    };
  }, [rive, playHeroEntry, onRequestSignup, onRequestLogin]);

  // Once auth resolves on this freshly-mounted instance: push name +
  // gender into the VM, then set the SAME boolean the user originally
  // pressed back to true -- Rive's own state machine conditions (on both
  // WaitingRoom's SM and HeroEntry's SM) take it from there, playing
  // through to "get_started_appearing" and stopping there to show the
  // "GET STARTED" button. We don't auto-advance past it -- the user
  // decides when to continue (see the click.getstarted listener below).
  useEffect(() => {
    if (!rive || !playHeroEntry || !heroGender || !authFlow) return;
    const vm = rive.viewModelInstance;
    if (!vm) return;

    const nameProp = vm.string("candidatename");
    if (heroName && nameProp) nameProp.value = heroName;

    const clickVM = vm.viewModel("click");
    const genderProp = clickVM?.number("gender");
    if (genderProp) genderProp.value = GENDER_TO_NUMBER[heroGender];

    // Must be set before the signup/ialreadyhasaccount flag below -- that
    // flag is what actually fires the transition, so skipstate needs to
    // already be in place for the condition it gates to see the right
    // value on that same tick.
    const skipStateProp = clickVM?.boolean("skipstate");
    if (skipStateProp) skipStateProp.value = skipEntryPop;

    const flagName = authFlow === "signup" ? "signup" : "ialreadyhasaccount";
    const flag = clickVM?.boolean(flagName);
    if (flag) flag.value = true;
  }, [rive, playHeroEntry, authFlow, heroGender, heroName, skipEntryPop]);

  // "GET STARTED" is a real Rive button on the canvas -- pressing it sets
  // click.getstarted, which drives get_started_disappearing -> calling_name
  // -> walking within Rive's own state machine. Hand off to the interview
  // console only once that full sequence has had time to finish playing.
  useEffect(() => {
    if (!rive || !playHeroEntry) return;
    const clickVM = rive.viewModelInstance?.viewModel("click");
    if (!clickVM) return;

    const getStarted = clickVM.boolean("getstarted");

    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    const onGetStarted = () => {
      if (!getStarted?.value) return;
      fallbackTimer = setTimeout(onHeroEntryDone, WALK_OFF_DURATION_MS);
    };

    getStarted?.on(onGetStarted);

    return () => {
      getStarted?.off(onGetStarted);
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, [rive, playHeroEntry, onHeroEntryDone]);

  return (
    <div className="waitingroom-frame" id="screen-waitingroom">
      <RiveComponent />
      {loadFailed && (
        <div style={{ color: "white", padding: "2rem", fontFamily: "monospace" }}>
          Failed to load /waiting_room.riv — check it&apos;s in frontend/public/
          and check the Network tab for the exact status code.
        </div>
      )}
    </div>
  );
}