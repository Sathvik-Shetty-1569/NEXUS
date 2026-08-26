from typing import Literal, Optional

from pydantic import BaseModel, EmailStr

Gender = Literal["male", "female"]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str
    name: str
    gender: Gender


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class MeResponse(BaseModel):
    id: str
    email: str
    name: Optional[str] = None
    gender: Optional[Gender] = None


class UpdateMeRequest(BaseModel):
    """
    Used to backfill name/gender for a user who signed up before this field
    existed, or as a fallback if the Google-signup state round-trip below
    ever needs a manual correction from the frontend.
    """
    name: Optional[str] = None
    gender: Optional[Gender] = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    message: str


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str
