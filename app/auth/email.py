"""
Minimal SMTP sender for password-reset links -- stdlib smtplib only, no new
dependency. Mirrors how Google OAuth degrades when unconfigured: if
SMTP_HOST is blank, we don't fail the request, we just log the link so
forgot-password still works in local/dev without real email credentials.
"""
import logging
import smtplib
from email.message import EmailMessage

from app.config import SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM

logger = logging.getLogger("anteroom.email")


def send_password_reset_email(to_email: str, reset_url: str) -> None:
    if not SMTP_HOST:
        logger.warning("SMTP not configured -- password reset link for %s: %s", to_email, reset_url)
        return

    msg = EmailMessage()
    msg["Subject"] = "Reset your Anteroom password"
    msg["From"] = SMTP_FROM
    msg["To"] = to_email
    msg.set_content(
        "Someone (hopefully you) asked to reset the password on your Anteroom account.\n\n"
        f"Reset it here -- this link expires in 30 minutes:\n{reset_url}\n\n"
        "If you didn't request this, you can safely ignore this email."
    )

    with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
        server.starttls()
        if SMTP_USER and SMTP_PASSWORD:
            server.login(SMTP_USER, SMTP_PASSWORD)
        server.send_message(msg)
