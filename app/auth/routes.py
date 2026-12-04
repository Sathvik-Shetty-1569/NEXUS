import base64
import json
import secrets
import urllib.parse
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.config import (
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI,
    FRONTEND_URL,
    RESET_TOKEN_EXPIRE_MINUTES,
)
from app.api.limits import limiter
from app.auth.security import (
    hash_password,
    verify_password,
    create_access_token,
    generate_reset_token,
    hash_reset_token,
)
from app.auth.email import send_password_reset_email
from app.auth.dependencies import get_current_user
from app.auth.schemas import (
    RegisterRequest,
    LoginRequest,
    TokenResponse,
    MeResponse,
    UpdateMeRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    ResetPasswordRequest,
)
from app.db.database import get_db
from app.db.models import User, PasswordResetToken

router = APIRouter(prefix="/auth", tags=["auth"])

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"

MIN_PASSWORD_LENGTH = 8
# bcrypt only reads the first 72 bytes of a password.
MAX_PASSWORD_BYTES = 72
STATE_COOKIE = "oauth_state"


def _check_password(password: str) -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise HTTPException(400, f"Password must be at least {MIN_PASSWORD_LENGTH} characters.")
    if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
        raise HTTPException(400, "Password is too long.")


@router.post("/register", response_model=TokenResponse)
@limiter.limit("10/minute")
def register(request: Request, req: RegisterRequest, db: Session = Depends(get_db)):
    _check_password(req.password)
    existing = db.query(User).filter(User.email == req.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with that email already exists.",
        )

    user = User(
        email=req.email,
        hashed_password=hash_password(req.password),
        name=req.name,
        gender=req.gender,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user_id=user.id, email=user.email)
    return TokenResponse(access_token=token)


@router.post("/login", response_model=TokenResponse)
@limiter.limit("10/minute")
def login(request: Request, req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email).first()

    if user is None or user.hashed_password is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )
    if not verify_password(req.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    token = create_access_token(user_id=user.id, email=user.email)
    return TokenResponse(access_token=token)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
@limiter.limit("5/minute")
def forgot_password(request: Request, req: ForgotPasswordRequest, db: Session = Depends(get_db)):
    # Always return the same message regardless of whether the email is
    # registered (or is a Google-only account with no password) -- otherwise
    # this endpoint becomes a way to probe which emails have accounts.
    generic_message = "If that email is registered, we've sent a reset link to it."

    user = db.query(User).filter(User.email == req.email).first()
    if user is not None and user.hashed_password is not None:
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used.is_(False),
        ).update({"used": True}, synchronize_session=False)

        raw_token, token_hash = generate_reset_token()
        expires_at = datetime.now(timezone.utc) + timedelta(minutes=RESET_TOKEN_EXPIRE_MINUTES)
        db.add(PasswordResetToken(user_id=user.id, token_hash=token_hash, expires_at=expires_at))
        db.commit()

        reset_url = f"{FRONTEND_URL}/#reset_token={raw_token}"
        send_password_reset_email(user.email, reset_url)

    return ForgotPasswordResponse(message=generic_message)


@router.post("/reset-password", response_model=TokenResponse)
@limiter.limit("10/minute")
def reset_password(request: Request, req: ResetPasswordRequest, db: Session = Depends(get_db)):
    _check_password(req.new_password)
    token_hash = hash_reset_token(req.token)
    record = db.query(PasswordResetToken).filter(PasswordResetToken.token_hash == token_hash).first()

    if record is None or record.used or record.expires_at < datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That reset link is invalid or has expired -- request a new one.",
        )

    user = db.query(User).filter(User.id == record.user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That account no longer exists.")

    user.hashed_password = hash_password(req.new_password)
    record.used = True
    db.commit()

    token = create_access_token(user_id=user.id, email=user.email)
    return TokenResponse(access_token=token)


def _encode_state(name: str | None, gender: str | None, intent: str) -> str:
    payload = {"csrf": secrets.token_urlsafe(12), "name": name, "gender": gender, "intent": intent}
    raw = json.dumps(payload).encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("utf-8")


def _decode_state(state: str) -> dict:
    try:
        raw = base64.urlsafe_b64decode(state.encode("utf-8"))
        return json.loads(raw)
    except Exception:
        return {}


@router.get("/google/login")
def google_login(intent: str = "login", name: str | None = None, gender: str | None = None):
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=status.HTTP_501_NOT_IMPLEMENTED,
                             detail="Google login isn't configured (missing GOOGLE_CLIENT_ID).")

    if intent not in ("login", "signup"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="intent must be 'login' or 'signup'.")

    if intent == "signup" and (not name or not gender):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST,
                             detail="name and gender are required to sign up.")

    if gender is not None and gender not in ("male", "female"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="gender must be 'male' or 'female'.")

    params = {
        "client_id": GOOGLE_CLIENT_ID,
        "redirect_uri": GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": "openid email profile",
        "access_type": "online",
        "prompt": "select_account",
        "state": _encode_state(name, gender, intent),
    }
    url = f"{GOOGLE_AUTH_URL}?{urllib.parse.urlencode(params)}"
    response = RedirectResponse(url)
    # Remember the state in this browser so the callback can prove the login
    # was started here (protects against login CSRF).
    response.set_cookie(
        STATE_COOKIE,
        params["state"],
        max_age=600,
        httponly=True,
        samesite="lax",
        secure=GOOGLE_REDIRECT_URI.startswith("https://"),
    )
    return response


@router.get("/google/callback")
def google_callback(
    code: str,
    state: str = "",
    oauth_state: str | None = Cookie(default=None),
    db: Session = Depends(get_db),
):
    if not GOOGLE_CLIENT_ID or not GOOGLE_CLIENT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google login isn't configured.",
        )

    if not oauth_state or not secrets.compare_digest(oauth_state.encode(), state.encode()):
        return RedirectResponse(f"{FRONTEND_URL}/#error=invalid_state")

    # Exchange the authorization code for tokens
    token_resp = httpx.post(
        GOOGLE_TOKEN_URL,
        data={
            "code": code,
            "client_id": GOOGLE_CLIENT_ID,
            "client_secret": GOOGLE_CLIENT_SECRET,
            "redirect_uri": GOOGLE_REDIRECT_URI,
            "grant_type": "authorization_code",
        },
    )
    if token_resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google token exchange failed.",
        )
    google_access_token = token_resp.json()["access_token"]

    # Fetch the user's profile (email + stable Google account id)
    userinfo_resp = httpx.get(
        GOOGLE_USERINFO_URL,
        headers={"Authorization": f"Bearer {google_access_token}"},
    )
    if userinfo_resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Fetching Google profile failed.",
        )
    profile = userinfo_resp.json()
    google_sub = profile["sub"]
    email = profile["email"]
    if not profile.get("email_verified"):
        return RedirectResponse(f"{FRONTEND_URL}/#error=email_not_verified")

    state_data = _decode_state(state) if state else {}
    intent = state_data.get("intent") or "login"
    pending_name = state_data.get("name") or profile.get("name")
    pending_gender = state_data.get("gender")

    user_by_sub = db.query(User).filter(User.google_sub == google_sub).first()
    user_by_email = None
    if user_by_sub is None:
        user_by_email = db.query(User).filter(User.email == email).first()
    existing_user = user_by_sub or user_by_email

    if intent == "login":
        if existing_user is None:
            # No matching account. Do NOT create one -- bounce to Signup.
            return RedirectResponse(f"{FRONTEND_URL}/#error=no_account&flow=login")
        if user_by_email is not None and user_by_email.hashed_password:
            # Registration doesn't verify email ownership, so whoever set this
            # password may not own the address. Never link automatically.
            return RedirectResponse(f"{FRONTEND_URL}/#error=account_exists&flow=login")
        if user_by_email is not None:
            user_by_email.google_sub = google_sub
        user = existing_user

    elif intent == "signup":
        if existing_user is not None:
            # Already registered -- bounce to Login instead of creating a dupe.
            return RedirectResponse(f"{FRONTEND_URL}/#error=account_exists&flow=signup")
        if not pending_name or not pending_gender:
            return RedirectResponse(f"{FRONTEND_URL}/#error=missing_info&flow=signup")
        user = User(email=email, google_sub=google_sub, name=pending_name, gender=pending_gender)
        db.add(user)

    else:
        return RedirectResponse(f"{FRONTEND_URL}/#error=invalid_intent")

    db.commit()
    db.refresh(user)

    token = create_access_token(user_id=user.id, email=user.email)
    response = RedirectResponse(f"{FRONTEND_URL}/#token={token}&flow={intent}")
    response.delete_cookie(STATE_COOKIE)
    return response



@router.get("/me", response_model=MeResponse)
def me(current_user: User = Depends(get_current_user)):
    return MeResponse(
        id=current_user.id,
        email=current_user.email,
        name=current_user.name,
        gender=current_user.gender,
    )


@router.patch("/me", response_model=MeResponse)
def update_me(
    req: UpdateMeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Fallback for backfilling name/gender -- e.g. an account created before
    this feature existed, or a Google user whose state round-trip somehow
    didn't carry gender through. Not part of the normal signup path.
    """
    if req.name is not None:
        current_user.name = req.name
    if req.gender is not None:
        current_user.gender = req.gender
    db.commit()
    db.refresh(current_user)
    return MeResponse(
        id=current_user.id,
        email=current_user.email,
        name=current_user.name,
        gender=current_user.gender,
    )