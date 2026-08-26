// interview.riv's "mouth" state machine (artboard "mouth", state machine
// "State Machine 1") is an Any-State selector: from any current mouth
// shape, an exact-match transition on CharacterVM.mouth.indexnum jumps
// straight to one of 9 named states. Confirmed directly in the Rive
// editor's state graph -- indexnum runs 1-9, in this exact order:
//   1=Rest 2=AEI 3=BMP 4=RV 5=O 6=L 7=CKGD 8=U 9=CH
// There is no state for 0 and nothing above 9 has a matching transition
// (the avatar just holds its last shape), so every value used here MUST
// be clamped to [1,9].
//
// The mapping from a TTS provider's raw output (Azure viseme_id, or
// ElevenLabs' per-character timestamps) into this 1-9 range happens
// server-side now (see app/services/mouth_shapes.py) so both providers
// emit the same already-clamped `mouth_index` on every VisemeEvent --
// this file only needs the constants and a defensive clamp.
export const RIV_MOUTH_INDEX = {
  Rest: 1,
  AEI: 2,
  BMP: 3,
  RV: 4,
  O: 5,
  L: 6,
  CKGD: 7,
  U: 8,
  CH: 9,
} as const;

export const RIV_MOUTH_MIN = 1;
export const RIV_MOUTH_MAX = 9;

export function clampRivMouthIndex(n: number): number {
  return Math.min(RIV_MOUTH_MAX, Math.max(RIV_MOUTH_MIN, Math.round(n)));
}
