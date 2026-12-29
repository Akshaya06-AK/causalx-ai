"""Authentication & RBAC security helpers using Argon2id and HttpOnly server sessions."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import logger
from app.db.database import get_db
from app.db.orm import SessionRecord, UserRecord

_password_hasher = PasswordHasher()
# Dummy Argon2id hash generated at startup so unknown-email logins perform comparable work.
_DUMMY_HASH = _password_hasher.hash(secrets.token_urlsafe(32))

MIN_PASSWORD_LENGTH = 10
_EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")
_MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    """SQLite may return naive datetimes even for timezone=True columns."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def normalize_email(email: str) -> str:
    cleaned = (email or "").strip().lower()
    if not _EMAIL_RE.match(cleaned) or len(cleaned) > 255:
        raise ValueError("Please provide a valid email address.")
    return cleaned


def validate_password_policy(password: str) -> str:
    if not password or len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters long.")
    if len(password) > 256:
        raise ValueError("Password exceeds maximum allowed length.")
    return password


def hash_password(plain_password: str) -> str:
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    if not plain_password or not password_hash:
        return False
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, InvalidHashError, VerificationError):
        return False


def dummy_verify(plain_password: str) -> None:
    try:
        _password_hasher.verify(_DUMMY_HASH, plain_password or "x")
    except Exception:
        pass


def digest_token(raw_token: str) -> str:
    """Hash a high-entropy session or CSRF token before DB storage (optional pepper via env)."""
    settings = get_settings()
    data = raw_token.encode("utf-8")
    if settings.session_pepper:
        return hmac.new(settings.session_pepper.encode("utf-8"), data, hashlib.sha256).hexdigest()
    return hashlib.sha256(data).hexdigest()


def create_server_session(
    db: Session,
    user: UserRecord,
    request: Optional[Request] = None,
) -> Tuple[SessionRecord, str, str]:
    """Create a persistent server-managed session and return (record, raw_session_token, raw_csrf_token)."""
    settings = get_settings()
    raw_session_token = secrets.token_urlsafe(32)
    raw_csrf_token = secrets.token_urlsafe(32)
    now = utcnow()
    expires_at = now + timedelta(hours=settings.session_ttl_hours)

    ip = None
    ua = None
    if request is not None:
        ip = request.client.host if request.client else None
        ua = (request.headers.get("user-agent") or "")[:255]

    rec = SessionRecord(
        token_hash=digest_token(raw_session_token),
        csrf_token_hash=digest_token(raw_csrf_token),
        user_id=user.id,
        ip_address=ip,
        user_agent=ua,
        created_at=now,
        last_seen_at=now,
        expires_at=expires_at,
        revoked_at=None,
    )
    user.last_login_at = now
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec, raw_session_token, raw_csrf_token


def set_auth_cookies(
    response: Response,
    raw_session_token: str,
    raw_csrf_token: str,
    expires_at: datetime,
) -> None:
    settings = get_settings()
    max_age = max(0, int((_as_utc(expires_at) - utcnow()).total_seconds()))
    response.set_cookie(
        key=settings.session_cookie_name,
        value=raw_session_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=raw_csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )


def clear_auth_cookies(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(key=settings.session_cookie_name, path="/")
    response.delete_cookie(key=settings.csrf_cookie_name, path="/")


def revoke_user_sessions(
    db: Session,
    user_id: int,
    *,
    exclude_session_id: Optional[int] = None,
) -> int:
    now = utcnow()
    rows = db.scalars(
        select(SessionRecord).where(
            SessionRecord.user_id == user_id,
            SessionRecord.revoked_at.is_(None),
        )
    ).all()
    count = 0
    for s in rows:
        if exclude_session_id is not None and s.id == exclude_session_id:
            continue
        s.revoked_at = now
        count += 1
    if count:
        db.commit()
    return count


def _resolve_active_session(
    request: Request,
    db: Session,
    *,
    enforce_csrf: bool = True,
) -> Tuple[SessionRecord, UserRecord]:
    settings = get_settings()
    raw_token = request.cookies.get(settings.session_cookie_name)
    if not raw_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )

    token_digest = digest_token(raw_token)
    sess = db.scalar(select(SessionRecord).where(SessionRecord.token_hash == token_digest))
    if not sess:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session. Please sign in again.",
        )

    now = utcnow()
    if sess.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session has been signed out or revoked. Please sign in again.",
        )

    if _as_utc(sess.expires_at) <= now:
        sess.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session has expired. Please sign in again.",
        )

    user = db.get(UserRecord, sess.user_id)
    if not user:
        sess.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account no longer exists.",
        )

    if not user.is_active:
        sess.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled. Contact an administrator.",
        )

    if user.role == "demo" and settings.is_production:
        sess.revoked_at = now
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Shared demo account is automatically disabled in production.",
        )

    if enforce_csrf and request.method.upper() in _MUTATING_METHODS:
        header_csrf = request.headers.get("x-csrf-token", "")
        cookie_csrf = request.cookies.get(settings.csrf_cookie_name, "")
        if not header_csrf or not cookie_csrf:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF token missing.",
            )
        if not hmac.compare_digest(header_csrf, cookie_csrf):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF token mismatch.",
            )
        if not hmac.compare_digest(digest_token(header_csrf), sess.csrf_token_hash):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF token validation failed.",
            )

    # Update rolling last_seen_at without unnecessary writes on every poll within 60s
    if (_as_utc(now) - _as_utc(sess.last_seen_at)).total_seconds() >= 60:
        sess.last_seen_at = now
        db.commit()

    return sess, user


def require_auth(
    request: Request,
    db: Session = Depends(get_db),
) -> UserRecord:
    """FastAPI dependency enforcing valid HttpOnly session + CSRF on mutating requests."""
    _sess, user = _resolve_active_session(request, db, enforce_csrf=True)
    return user


def require_auth_session(
    request: Request,
    db: Session = Depends(get_db),
) -> Tuple[SessionRecord, UserRecord]:
    """FastAPI dependency returning both the active SessionRecord and UserRecord."""
    return _resolve_active_session(request, db, enforce_csrf=True)


def require_admin(
    user: UserRecord = Depends(require_auth),
) -> UserRecord:
    """FastAPI dependency enforcing admin role."""
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges are required for this action.",
        )
    return user


def require_write_access(
    user: UserRecord = Depends(require_auth),
) -> UserRecord:
    """FastAPI dependency blocking strictly read-only demo accounts from write operations."""
    if user.role == "demo":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo account has strictly read-only access. Sign in with a reviewer or admin account to perform this action.",
        )
    return user


def ensure_demo_account(db: Session) -> Optional[UserRecord]:
    """Provision the shared strictly read-only demo account using Argon2id hashing.

    Always disabled in production (CAUSALX_ENV=production), regardless of
    CAUSALX_ENABLE_DEMO_ACCOUNT, and revokes any existing demo sessions.
    """
    settings = get_settings()
    if settings.is_production:
        demo_users = db.scalars(select(UserRecord).where(UserRecord.role == "demo")).all()
        for du in demo_users:
            revoke_user_sessions(db, du.id)
        logger.info("Shared demo account is automatically disabled in production mode.")
        return None
    if not settings.demo_account_enabled:
        return None

    try:
        email = normalize_email(settings.demo_account_email)
        password = validate_password_policy(settings.demo_account_password)
    except ValueError as exc:
        logger.warning("Skipping demo account provisioning due to validation error: %s", exc)
        return None

    existing = db.scalar(select(UserRecord).where(UserRecord.email == email))
    if existing is not None:
        # Never allow an account using the reserved demo email to gain elevated privileges.
        if existing.role != "demo":
            logger.warning("Refusing to alter existing non-demo account at '%s'.", email)
        return existing

    demo_user = UserRecord(
        name=settings.demo_account_name or "Shared Demo Reviewer",
        email=email,
        password_hash=hash_password(password),
        role="demo",
        job_title="Shared Demonstration Access (Read-Only)",
        is_active=True,
        must_change_password=False,
    )
    db.add(demo_user)
    db.commit()
    db.refresh(demo_user)
    logger.info("Shared read-only demo account provisioned for %s", email)
    return demo_user


def bootstrap_admin_from_env(db: Session) -> Optional[UserRecord]:
    """Optionally create the initial admin account from env vars ONLY when no admin exists."""
    settings = get_settings()
    if not settings.bootstrap_admin_email or not settings.bootstrap_admin_password:
        return None

    existing_admin = db.scalar(select(UserRecord).where(UserRecord.role == "admin"))
    if existing_admin is not None:
        return None

    try:
        email = normalize_email(settings.bootstrap_admin_email)
        password = validate_password_policy(settings.bootstrap_admin_password)
    except ValueError as exc:
        logger.warning("Skipping env admin bootstrap due to validation error: %s", exc)
        return None

    existing_user = db.scalar(select(UserRecord).where(UserRecord.email == email))
    if existing_user is not None:
        logger.warning("Skipping env admin bootstrap: email already belongs to an existing account.")
        return None

    name = settings.bootstrap_admin_name or "Platform Administrator"
    admin = UserRecord(
        name=name,
        email=email,
        password_hash=hash_password(password),
        role="admin",
        job_title="Platform Administrator",
        is_active=True,
        must_change_password=False,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    logger.info("Initial admin account bootstrapped from environment variables for %s", email)
    return admin
