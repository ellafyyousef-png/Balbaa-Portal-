from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from app.config import settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), password_hash.encode())
    except ValueError:
        return False


def create_access_token(user_id: int, viewer_id: int | None = None) -> str:
    """viewer_id set = an admin's read-only "view as" token for user_id (1 hour)."""
    hours = 1 if viewer_id else settings.access_token_hours
    payload = {"sub": str(user_id), "exp": datetime.now(timezone.utc) + timedelta(hours=hours)}
    if viewer_id:
        payload["viewer"] = str(viewer_id)
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_token(token: str) -> tuple[int, int | None] | None:
    """(user_id, viewer_id or None), or None if the token is bad or expired."""
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])
        return int(payload["sub"]), int(payload["viewer"]) if "viewer" in payload else None
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def decode_access_token(token: str) -> int | None:
    got = decode_token(token)
    return got[0] if got else None
