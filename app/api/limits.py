"""One shared per-IP rate limiter, used by the API and auth routes."""

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
