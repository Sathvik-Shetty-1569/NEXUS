"""
One-off script: synthesizes door-open and footstep SFX as plain WAV files,
stdlib only (wave + math + random), no external assets or licensing
concerns -- same "generated, not sourced" approach as gameAudio.ts's
background music. Meant to be imported as audio assets inside the Rive
editor and triggered from the actual state machine timeline (door-open at
calling_name, footsteps during walking), since that's frame-accurate in a
way JS-side timing can't reliably match.

Run once: python scripts/gen_sfx.py  (writes into frontend/public/sfx/)
Not part of the app build -- these are source material for the Rive editor,
not files the frontend loads directly.
"""

import math
import random
import struct
import wave
import os

SAMPLE_RATE = 44100
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "public", "sfx")


def write_wav(filename: str, samples: list[float]):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, filename)
    with wave.open(path, "w") as f:
        f.setnchannels(1)
        f.setsampwidth(2)  # 16-bit
        f.setframerate(SAMPLE_RATE)
        frames = b"".join(struct.pack("<h", max(-32767, min(32767, int(s * 32767)))) for s in samples)
        f.writeframes(frames)
    print(f"wrote {path} ({len(samples) / SAMPLE_RATE:.2f}s)")


def envelope(i: int, n: int, attack: int, decay_rate: float) -> float:
    if i < attack:
        return i / attack
    return math.exp(-decay_rate * (i - attack) / SAMPLE_RATE)


def smooth(samples: list[float], passes: int = 2) -> list[float]:
    """Crude 3-tap moving-average lowpass, applied a few times -- no scipy
    available, this is enough to knock the harshness off raw noise."""
    out = samples
    for _ in range(passes):
        smoothed = out[:]
        for i in range(1, len(out) - 1):
            smoothed[i] = (out[i - 1] + out[i] + out[i + 1]) / 3
        out = smoothed
    return out


def gen_door_open():
    """Soft, cheerful 'fwoop' -- a quick upward pitch sweep (sine, not the
    harsher sawtooth this used to be) plus a light settling tap, same
    quiet/soft direction as the footsteps below rather than a realistic
    creaky hinge. Think a classic platformer's door/pipe/portal sound."""
    duration = 0.28
    n = int(SAMPLE_RATE * duration)
    samples = []
    for i in range(n):
        t = i / SAMPLE_RATE
        progress = i / n
        freq = 220 + 260 * progress  # rises -- "opening up", not a downward creak
        tone = math.sin(2 * math.pi * freq * t)
        wobble = 1 + 0.12 * math.sin(2 * math.pi * 9 * t)  # light character, not a heavy tremolo
        env = envelope(i, n, attack=int(0.01 * SAMPLE_RATE), decay_rate=6) * wobble
        samples.append(tone * env * 0.3)

    # soft settling tap at the end -- much quieter than the old thud
    tap_n = int(SAMPLE_RATE * 0.09)
    for i in range(tap_n):
        t = i / SAMPLE_RATE
        env = envelope(i, tap_n, attack=int(0.002 * SAMPLE_RATE), decay_rate=32)
        samples.append(math.sin(2 * math.pi * 140 * t) * env * 0.22)

    write_wav("door_open.wav", samples)


def gen_footstep(filename: str, base_freq: float = 150, seed: int = 0):
    """Soft, snappy 'pat' -- classic platformer walk-cycle character (think
    the original Mario games), not a realistic thump. Short pitched tone
    with a fast downward slide, blended with a touch of heavily-smoothed
    (near-silent) noise for texture, kept quiet and brief so it reads as
    light footsteps rather than a heavy footfall."""
    rnd = random.Random(seed)
    duration = 0.075
    n = int(SAMPLE_RATE * duration)

    noise = [rnd.uniform(-1, 1) for _ in range(n)]
    noise = smooth(noise, passes=5)  # heavier smoothing than the old thump -- softer, duller

    samples = []
    for i in range(n):
        t = i / SAMPLE_RATE
        progress = i / n
        freq = base_freq * (1 - 0.35 * progress)  # quick downward slide, "boop" character
        tone = math.sin(2 * math.pi * freq * t)
        env = envelope(i, n, attack=int(0.001 * SAMPLE_RATE), decay_rate=48)
        samples.append((tone * 0.75 + noise[i] * 0.25) * env * 0.22)  # quiet -- "soft," not a thud

    write_wav(filename, samples)


if __name__ == "__main__":
    gen_door_open()
    gen_footstep("footstep_a.wav", base_freq=150, seed=1)
    gen_footstep("footstep_b.wav", base_freq=175, seed=2)
