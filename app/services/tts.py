"""
Synthesizes interviewer question audio + a mouth-shape timeline, via
whichever provider TTS_PROVIDER selects. Both providers return the same
shape (TTSResult: base64 audio + a list of already-clamped riv mouth
indices, see app/services/mouth_shapes.py) so the frontend never needs to
know which one produced a given response.

Soft-fails by design: missing config or any synthesis error returns None
instead of raising -- callers fall back to a text-only response rather
than breaking the interview flow over a voice feature.
"""

import base64
import logging
from dataclasses import dataclass, field

import httpx

from app.config import (
    TTS_PROVIDER,
    ELEVENLABS_API_KEY,
    ELEVENLABS_VOICE_ID,
    ELEVENLABS_MODEL_ID,
    AZURE_SPEECH_KEY,
    AZURE_SPEECH_REGION,
    AZURE_SPEECH_VOICE,
)
from app.services.mouth_shapes import azure_viseme_to_riv_index, characters_to_riv_frames

logger = logging.getLogger("anteroom")

ELEVENLABS_TIMEOUT_SECONDS = 20


@dataclass
class VisemeFrame:
    offset_ms: int
    mouth_index: int


@dataclass
class TTSResult:
    audio_base64: str
    visemes: list[VisemeFrame] = field(default_factory=list)


def synthesize_question_audio(text: str) -> TTSResult | None:
    if TTS_PROVIDER == "elevenlabs":
        return _synthesize_elevenlabs(text)
    if TTS_PROVIDER == "azure":
        return _synthesize_azure(text)
    return None


def _synthesize_elevenlabs(text: str) -> TTSResult | None:
    if not ELEVENLABS_API_KEY or not ELEVENLABS_VOICE_ID:
        return None

    try:
        response = httpx.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}/with-timestamps",
            headers={
                "xi-api-key": ELEVENLABS_API_KEY,
                "Content-Type": "application/json",
            },
            json={"text": text, "model_id": ELEVENLABS_MODEL_ID},
            timeout=ELEVENLABS_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        data = response.json()

        alignment = data["alignment"]
        raw_frames = characters_to_riv_frames(
            alignment["characters"], alignment["character_start_times_seconds"]
        )

        return TTSResult(
            audio_base64=data["audio_base64"],
            visemes=[VisemeFrame(offset_ms=ms, mouth_index=idx) for ms, idx in raw_frames],
        )
    except Exception:
        logger.exception("ElevenLabs TTS synthesis failed")
        return None


def _synthesize_azure(text: str) -> TTSResult | None:
    if not AZURE_SPEECH_KEY:
        return None

    import azure.cognitiveservices.speech as speechsdk

    try:
        speech_config = speechsdk.SpeechConfig(
            subscription=AZURE_SPEECH_KEY, region=AZURE_SPEECH_REGION
        )
        speech_config.speech_synthesis_voice_name = AZURE_SPEECH_VOICE
        speech_config.set_speech_synthesis_output_format(
            speechsdk.SpeechSynthesisOutputFormat.Audio16Khz32KBitRateMonoMp3
        )

        # audio_config=None -- synthesize to an in-memory buffer instead of
        # a speaker/file; the bytes come back on the result object.
        synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=None)

        visemes: list[VisemeFrame] = []

        def on_viseme(evt: "speechsdk.SpeechSynthesisVisemeEventArgs"):
            # audio_offset is in 100-nanosecond ticks -- /10000 to get ms.
            visemes.append(
                VisemeFrame(
                    offset_ms=evt.audio_offset // 10000,
                    mouth_index=azure_viseme_to_riv_index(evt.viseme_id),
                )
            )

        synthesizer.viseme_received.connect(on_viseme)

        result = synthesizer.speak_text_async(text).get()

        if result.reason != speechsdk.ResultReason.SynthesizingAudioCompleted:
            details = result.cancellation_details
            logger.warning(
                f"Azure TTS did not complete: reason={result.reason} "
                f"details={details.reason if details else None} "
                f"error={details.error_details if details else None}"
            )
            return None

        return TTSResult(
            audio_base64=base64.b64encode(result.audio_data).decode("ascii"),
            visemes=visemes,
        )
    except Exception:
        logger.exception("Azure TTS synthesis failed")
        return None
