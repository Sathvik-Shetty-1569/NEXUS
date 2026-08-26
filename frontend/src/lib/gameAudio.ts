"use client";

// Procedurally generated audio -- Web Audio API oscillators only, no
// asset files. Deliberately chiptune/retro-game in character (square/
// triangle waves, a short looping arpeggio) rather than anything trying
// to sound like a real office/orchestral score -- that's the "game vibe,
// not office vibe" the background music is meant to have.
//
// Autoplay policy: browsers only allow AudioContext to actually produce
// sound after a genuine user gesture. initAudioUnlock() below wires a
// one-time listener that resumes the context on the very first
// click/keydown anywhere on the page, then removes itself.

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let musicGain: GainNode | null = null;
let schedulerId: number | null = null;
let nextNoteTime = 0;
let stepIndex = 0;
let musicWanted = false; // survives across suspended/not-yet-unlocked audio

// "Upbeat arcade" -- picked from four auditioned variants (see git history
// / the removed audio-picker page) over the original slower minor-key loop.
const TEMPO_BPM = 154;
const STEP_SECONDS = 60 / TEMPO_BPM / 2; // eighth notes
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_SECONDS = 0.15;
const MUSIC_VOLUME = 0.16; // ambient, meant to sit under the UI, not dominate

// A short 16-step bright major-key arpeggio -- lead + bass both square wave
// for a punchier, more "classic platformer menu" character than a softer
// triangle bass would give. `null` = rest. Loops seamlessly since the
// pattern always returns to its start note.
const LEAD_PATTERN: (number | null)[] = [
  523.25, 659.25, 783.99, 659.25, 523.25, 659.25, 783.99, 987.77,
  880, 783.99, 659.25, 783.99, 880, 783.99, 659.25, 523.25,
];
const BASS_PATTERN: (number | null)[] = [
  130.81, null, 130.81, null, 196, null, 196, null,
  220, null, 220, null, 164.81, null, 164.81, null,
];

// Safari's legacy prefixed constructor -- not in the standard lib.dom.d.ts.
interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

function getAudioCtor(): typeof AudioContext | undefined {
  if (typeof window === "undefined") return undefined;
  return window.AudioContext || (window as WindowWithWebkitAudio).webkitAudioContext;
}

function ensureContext(): AudioContext | null {
  const Ctor = getAudioCtor();
  if (!Ctor) return null; // no Web Audio support -- fail silently, no music
  if (!audioCtx) {
    audioCtx = new Ctor();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = 1;
    masterGain.connect(audioCtx.destination);
    musicGain = audioCtx.createGain();
    musicGain.gain.value = MUSIC_VOLUME;
    musicGain.connect(masterGain);
  }
  return audioCtx;
}

function playNote(freq: number, time: number, duration: number, type: OscillatorType, dest: GainNode, peak: number) {
  const ctx = audioCtx;
  if (!ctx) return;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const env = ctx.createGain();
  // Short linear attack then exponential decay -- avoids the audible
  // "click" a hard on/off transition would produce.
  env.gain.setValueAtTime(0, time);
  env.gain.linearRampToValueAtTime(peak, time + 0.015);
  env.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(env);
  env.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.02);
}

function scheduler() {
  if (!audioCtx || !musicGain) return;
  while (nextNoteTime < audioCtx.currentTime + SCHEDULE_AHEAD_SECONDS) {
    const lead = LEAD_PATTERN[stepIndex % LEAD_PATTERN.length];
    const bass = BASS_PATTERN[stepIndex % BASS_PATTERN.length];
    if (lead != null) playNote(lead, nextNoteTime, STEP_SECONDS * 0.9, "square", musicGain, 0.5);
    if (bass != null) playNote(bass, nextNoteTime, STEP_SECONDS * 1.8, "square", musicGain, 0.6);
    nextNoteTime += STEP_SECONDS;
    stepIndex++;
  }
}

/** Call once, early (e.g. on the root screen's mount) -- arms a one-time
 *  listener that unlocks the AudioContext on the user's first interaction,
 *  satisfying the browser autoplay policy. Safe to call more than once. */
export function initAudioUnlock() {
  if (typeof window === "undefined") return;
  const unlock = () => {
    const ctx = ensureContext();
    if (ctx && ctx.state === "suspended") ctx.resume();
    if (musicWanted) startScheduler();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

function startScheduler() {
  const ctx = ensureContext();
  if (!ctx || schedulerId != null) return;
  if (ctx.state === "suspended") return; // will start once initAudioUnlock's listener fires
  nextNoteTime = ctx.currentTime + 0.05;
  stepIndex = 0;
  schedulerId = window.setInterval(scheduler, LOOKAHEAD_MS);
}

/** Start (or resume) the background loop. Safe to call repeatedly --
 *  no-ops if already playing. Silently does nothing until the browser has
 *  granted audio permission via a user gesture (see initAudioUnlock). */
export function startMusic() {
  musicWanted = true;
  startScheduler();
}

/** Stop scheduling new notes. Any already-scheduled notes finish naturally
 *  (they're at most SCHEDULE_AHEAD_SECONDS long) rather than cutting off
 *  mid-note. */
export function pauseMusic() {
  musicWanted = false;
  if (schedulerId != null) {
    clearInterval(schedulerId);
    schedulerId = null;
  }
}

export function resumeMusic() {
  startMusic();
}

/** One-shot: a short three-note ascending blip, the classic retro
 *  "confirm / moving to the next screen" jingle. Used for the
 *  setup-screen -> interview-screen transition. */
export function playTransitionSfx() {
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === "suspended") ctx.resume();
  const now = ctx.currentTime;
  const notes: [number, number][] = [
    [523.25, 0],
    [659.25, 0.09],
    [783.99, 0.18],
  ];
  for (const [freq, delay] of notes) {
    playNote(freq, now + delay, 0.16, "square", masterGain, 0.32);
  }
}
