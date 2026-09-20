import os
from dotenv import load_dotenv

load_dotenv()

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")

PINECONE_API_KEY = os.getenv("PINECONE_API_KEY")
PINECONE_INDEX_NAME = os.getenv("PINECONE_INDEX_NAME", "anteroom-interview-kb")
PINECONE_ENVIRONMENT = os.getenv("PINECONE_ENVIRONMENT", "us-east-1")

EMBEDDING_MODEL = os.getenv("EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2")
RERANKER_MODEL = os.getenv("RERANKER_MODEL", "cross-encoder/ms-marco-MiniLM-L-6-v2")

# --- Persistence ---
# Postgres backs users, interview history, the LangGraph checkpointer, AND
# the BM25 corpus mirror -- deliberately one database for all durable
# state, so there's nothing on local disk that a redeploy could wipe.
DATABASE_URL = os.getenv(
    "DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/anteroom"
)

# --- Auth (JWT-based sessions, email+password and Google OAuth) ---
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
JWT_ALGORITHM = "HS256"
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))  # 24h

GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID")
GOOGLE_CLIENT_SECRET = os.getenv("GOOGLE_CLIENT_SECRET")
GOOGLE_REDIRECT_URI = os.getenv(
    "GOOGLE_REDIRECT_URI", "http://localhost:8000/auth/google/callback"
)
# Where to send the browser after a successful Google login
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:8000")

# --- Password reset email (SMTP) ---
# Leave SMTP_HOST blank to disable actual email delivery -- the reset link
# is logged to the server console instead, so local dev works without real
# email credentials. See app/auth/email.py.
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
SMTP_FROM = os.getenv("SMTP_FROM", "Anteroom <no-reply@anteroom.local>")
RESET_TOKEN_EXPIRE_MINUTES = int(os.getenv("RESET_TOKEN_EXPIRE_MINUTES", "30"))

# --- Rate limiting (protects Groq spend) ---
GROQ_RATE_LIMIT_CALLS = int(os.getenv("GROQ_RATE_LIMIT_CALLS", "20"))
GROQ_RATE_LIMIT_PERIOD_SECONDS = float(os.getenv("GROQ_RATE_LIMIT_PERIOD_SECONDS", "60"))

# --- TTS / lip sync ---
# TTS_PROVIDER picks which service generates question audio + the mouth
# timeline: "elevenlabs" or "azure". Leave the corresponding provider's
# key unset (or TTS_PROVIDER blank) to disable voice + lip sync entirely
# -- /start_interview and /submit_answer fall back to text-only responses
# (audio_base64=None, visemes=[]) instead of failing the request. See
# app/services/tts.py.
TTS_PROVIDER = os.getenv("TTS_PROVIDER", "elevenlabs")

# ElevenLabs -- free-tier signup, no subscription/billing wall. Voice ID
# comes from the Voice Library in your ElevenLabs dashboard (click a
# voice -> copy its ID). Model must support the /with-timestamps endpoint;
# eleven_multilingual_v2 does.
ELEVENLABS_API_KEY = os.getenv("ELEVENLABS_API_KEY")
ELEVENLABS_VOICE_ID = os.getenv("ELEVENLABS_VOICE_ID")
ELEVENLABS_MODEL_ID = os.getenv("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2")

# Azure Speech SDK -- native phoneme-aligned visemes, but requires a full
# Azure subscription to set up.
AZURE_SPEECH_KEY = os.getenv("AZURE_SPEECH_KEY")
AZURE_SPEECH_REGION = os.getenv("AZURE_SPEECH_REGION", "eastus")
AZURE_SPEECH_VOICE = os.getenv("AZURE_SPEECH_VOICE", "en-US-GuyNeural")

if not GROQ_API_KEY:
    raise RuntimeError("GROQ_API_KEY missing. Copy .env.example to .env and fill it in.")

if not JWT_SECRET_KEY:
    raise RuntimeError(
        "JWT_SECRET_KEY missing. Generate one with: "
        "python -c \"import secrets; print(secrets.token_urlsafe(32))\" "
        "and put it in .env."
    )
