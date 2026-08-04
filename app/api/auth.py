"""
Simple static API key auth. Callers must send:

    X-API-Key: <NEXUS_API_KEY>

This is intentionally minimal (single shared secret, no per-user identity).
If you need per-user auth or multiple keys, swap this for something like
OAuth2/JWT -- but for a single-tenant demo/portfolio deployment this is
enough to stop randoms from hitting your Groq bill.
"""

from fastapi import Security, HTTPException, status
from fastapi.security import APIKeyHeader

from app.config import NEXUS_API_KEY

_api_key_header = APIKeyHeader(name="X-API-Key", auto_error=False)


def require_api_key(api_key: str | None = Security(_api_key_header)) -> None:
    if api_key is None or api_key != NEXUS_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid X-API-Key header.",
        )
