"""
Single source of truth for interview.riv's 9 mouth states (CharacterVM.mouth
.indexnum, range 1-9, confirmed directly in the Rive editor's state graph)
and the two provider-specific mappings that land on them:
  - Azure Speech SDK's standard 0-21 viseme_id set
  - a spelling-based character heuristic for ElevenLabs, which only gives
    us character-level timestamps, not phoneme/viseme classification

Both TTS providers in app/services/tts.py map into RIV_MOUTH_INDEX here so
the frontend never needs to know which provider produced a given
VisemeEvent -- it just gets an already-clamped 1-9 mouth_index.
"""

RIV_MOUTH_INDEX = {
    "Rest": 1,
    "AEI": 2,
    "BMP": 3,
    "RV": 4,
    "O": 5,
    "L": 6,
    "CKGD": 7,
    "U": 8,
    "CH": 9,
}

RIV_MOUTH_MIN = 1
RIV_MOUTH_MAX = 9


def clamp_riv_mouth_index(n: int) -> int:
    return min(RIV_MOUTH_MAX, max(RIV_MOUTH_MIN, round(n)))


# --- Azure viseme_id (0-21) -> riv mouth index ---
# Grouped by which mouth shape each phoneme actually produces -- a
# best-effort visual grouping (see frontend/src/lib/visemeMap.ts, which
# used to hold this table before mapping moved server-side).
AZURE_VISEME_TO_RIV_INDEX: dict[int, int] = {
    0: RIV_MOUTH_INDEX["Rest"],
    1: RIV_MOUTH_INDEX["AEI"],
    2: RIV_MOUTH_INDEX["AEI"],
    4: RIV_MOUTH_INDEX["AEI"],
    6: RIV_MOUTH_INDEX["AEI"],
    11: RIV_MOUTH_INDEX["AEI"],
    3: RIV_MOUTH_INDEX["O"],
    8: RIV_MOUTH_INDEX["O"],
    9: RIV_MOUTH_INDEX["O"],
    10: RIV_MOUTH_INDEX["O"],
    7: RIV_MOUTH_INDEX["U"],
    5: RIV_MOUTH_INDEX["RV"],
    13: RIV_MOUTH_INDEX["RV"],
    14: RIV_MOUTH_INDEX["L"],
    16: RIV_MOUTH_INDEX["CH"],
    21: RIV_MOUTH_INDEX["BMP"],
    12: RIV_MOUTH_INDEX["CKGD"],
    15: RIV_MOUTH_INDEX["CKGD"],
    17: RIV_MOUTH_INDEX["CKGD"],
    18: RIV_MOUTH_INDEX["CKGD"],
    19: RIV_MOUTH_INDEX["CKGD"],
    20: RIV_MOUTH_INDEX["CKGD"],
}


def azure_viseme_to_riv_index(viseme_id: int) -> int:
    return AZURE_VISEME_TO_RIV_INDEX.get(viseme_id, RIV_MOUTH_INDEX["Rest"])


# --- ElevenLabs character -> riv mouth index ---
# ElevenLabs' timestamps endpoint gives per-character timing, not phonemes
# -- there's no linguistic library involved, just a spelling heuristic
# (same approach as the rive.expert lip-sync tool this was modeled after).
# It's approximate by nature: e.g. the "a" in "cat" and the "a" in
# "father" get the same mouth shape even though they sound different.
_AEI_CHARS = set("aeiy")
_O_CHARS = set("o")
_U_CHARS = set("uw")
_BMP_CHARS = set("bmp")
_RV_CHARS = set("r")
_L_CHARS = set("l")
_CH_CHARS = set("j")

# Checked as a 2-character lookahead before falling back to single-char
# mapping, so "ch"/"sh" don't get split into their individual letters.
_DIGRAPH_TO_RIV_INDEX: dict[str, int] = {
    "ch": RIV_MOUTH_INDEX["CH"],
    "sh": RIV_MOUTH_INDEX["CH"],
    "th": RIV_MOUTH_INDEX["CKGD"],
}


def char_to_riv_index(ch: str) -> int:
    c = ch.lower()
    if c in _AEI_CHARS:
        return RIV_MOUTH_INDEX["AEI"]
    if c in _O_CHARS:
        return RIV_MOUTH_INDEX["O"]
    if c in _U_CHARS:
        return RIV_MOUTH_INDEX["U"]
    if c in _BMP_CHARS:
        return RIV_MOUTH_INDEX["BMP"]
    if c in _RV_CHARS:
        return RIV_MOUTH_INDEX["RV"]
    if c in _L_CHARS:
        return RIV_MOUTH_INDEX["L"]
    if c in _CH_CHARS:
        return RIV_MOUTH_INDEX["CH"]
    if c.isalpha():
        return RIV_MOUTH_INDEX["CKGD"]  # catch-all consonant bucket
    return RIV_MOUTH_INDEX["Rest"]  # whitespace, punctuation, digits


# Character-level timing means two genuinely different mouth shapes can
# land as little as 20-40ms apart (typical letter-to-letter spacing at
# normal speech rate) -- switching the rig on every one of those reads as
# a rapid twitch, not speech. Real visual speech holds each shape roughly
# 80-150ms before moving on; MIN_HOLD_MS enforces a floor on that so
# transitions stay perceptible mouth movements instead of a flicker.
MIN_HOLD_MS = 90


def characters_to_riv_frames(characters: list[str], start_times_seconds: list[float]) -> list[tuple[int, int]]:
    """
    Turns ElevenLabs' per-character alignment into a compact list of
    (offset_ms, riv_mouth_index) frames -- digraph-aware, with consecutive
    characters that land on the same mouth shape collapsed into a single
    frame (mirrors the rive.expert tool's "ll" -> one frame behavior), and
    a MIN_HOLD_MS floor between distinct frames so the mapping's natural
    per-character granularity doesn't read as a rapid twitch (see
    MIN_HOLD_MS above) -- a shape that would flip back off again before
    that floor is up just gets skipped, extending whatever shape was
    already showing instead of interrupting it.
    """
    n = len(characters)
    raw_frames: list[tuple[int, int]] = []
    i = 0
    while i < n:
        two = (characters[i] + characters[i + 1]).lower() if i + 1 < n else ""
        if two in _DIGRAPH_TO_RIV_INDEX:
            idx = _DIGRAPH_TO_RIV_INDEX[two]
            start = start_times_seconds[i]
            i += 2
        else:
            idx = char_to_riv_index(characters[i])
            start = start_times_seconds[i]
            i += 1

        while i < n:
            two = (characters[i] + characters[i + 1]).lower() if i + 1 < n else ""
            if two in _DIGRAPH_TO_RIV_INDEX and _DIGRAPH_TO_RIV_INDEX[two] == idx:
                i += 2
                continue
            if char_to_riv_index(characters[i]) == idx:
                i += 1
                continue
            break

        raw_frames.append((round(start * 1000), idx))

    frames: list[tuple[int, int]] = []
    for offset_ms, idx in raw_frames:
        if frames and offset_ms - frames[-1][0] < MIN_HOLD_MS:
            continue
        frames.append((offset_ms, idx))

    return frames
