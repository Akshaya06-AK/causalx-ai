"""Authentication and admin-only user management REST routes.

Public registration is intentionally NOT provided. Accounts are created only
by an administrator or via the initial bootstrap CLI / environment variables.
"""

from __future__ import annotations

import secrets
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import asc, select
from sqlalchemy.orm import Session

from app.core.auth import (
    clear_auth_cookies,
    create_server_session,
    digest_token,
    dummy_verify,
    hash_password,
    normalize_email,
    require_admin,
    require_auth_session,
    revoke_user_sessions,
    set_auth_cookies,
    utcnow,
    validate_password_policy,
    verify_password,
)
from app.core.config import get_settings
from app.db.database import get_db
from app.db.orm import SessionRecord, UserRecord
from app.models.schemas import (
    AdminCreateUserRequest,
    AdminResetPasswordRequest,
    AdminUpdateUserRequest,
    AuthSessionResponse,
    ChangePasswordRequest,
    LoginRequest,
    UserOut,
)
from app.services.investigation_service import write_audit_log

auth_router = APIRouter(prefix="/api/auth", tags=["Authentication"])
admin_router = APIRouter(prefix="/api/admin", tags=["Admin Account Management"])


def _to_user_out(user: UserRecord) -> UserOut:
    return UserOut.model_validate(user, from_attributes=True)


@auth_router.post("/login", response_model=AuthSessionResponse, summary="Authenticate with email and password")
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthSessionResponse:
    try:
        email = normalize_email(payload.email)
    except ValueError:
        dummy_verify(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user = db.scalar(select(UserRecord).where(UserRecord.email == email))
    if not user:
        dummy_verify(payload.password)
        write_audit_log(
            db,
            incident_id=None,
            actor=email,
            action="auth_login_failed",
            resource="auth/login",
            mode="auth",
            details={"reason": "invalid_credentials"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not verify_password(payload.password, user.password_hash):
        write_audit_log(
            db,
            incident_id=None,
            actor=email,
            action="auth_login_failed",
            resource="auth/login",
            mode="auth",
            details={"reason": "invalid_credentials"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    # Only reveal disabled status AFTER password proof to prevent unauthenticated account probing
    if not user.is_active:
        write_audit_log(
            db,
            incident_id=None,
            actor=user.email,
            action="auth_login_disabled",
            resource="auth/login",
            mode="auth",
            details={"reason": "account_disabled"},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been disabled. Contact an administrator.",
        )

    settings = get_settings()
    if user.role == "demo" and settings.is_production:
        write_audit_log(
            db,
            incident_id=None,
            actor=user.email,
            action="auth_login_demo_blocked_production",
            resource="auth/login",
            mode="auth",
            details={"reason": "demo_disabled_in_production"},
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Shared demo account is automatically disabled in production.",
        )

    sess, raw_session_token, raw_csrf_token = create_server_session(db, user, request)
    set_auth_cookies(response, raw_session_token, raw_csrf_token, sess.expires_at)

    write_audit_log(
        db,
        incident_id=None,
        actor=user.email,
        action="auth_login_success",
        resource="auth/login",
        mode="auth",
        details={"role": user.role},
    )

    return AuthSessionResponse(
        user=_to_user_out(user),
        csrf_token=raw_csrf_token,
        expires_at=sess.expires_at,
    )


@auth_router.get("/me", response_model=AuthSessionResponse, summary="Inspect active authenticated session")
def get_me(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
    session_and_user: tuple[SessionRecord, UserRecord] = Depends(require_auth_session),
) -> AuthSessionResponse:
    settings = get_settings()
    sess, user = session_and_user
    # Return existing CSRF token from cookie if it matches the server hash; otherwise rotate cleanly
    raw_csrf = request.cookies.get(settings.csrf_cookie_name, "")
    if not raw_csrf or digest_token(raw_csrf) != sess.csrf_token_hash:
        raw_csrf = secrets.token_urlsafe(32)
        sess.csrf_token_hash = digest_token(raw_csrf)
        db.commit()
        response.set_cookie(
            key=settings.csrf_cookie_name,
            value=raw_csrf,
            httponly=False,
            secure=settings.cookie_secure,
            samesite="lax",
            path="/",
        )
    return AuthSessionResponse(
        user=_to_user_out(user),
        csrf_token=raw_csrf,
        expires_at=sess.expires_at,
    )


@auth_router.post("/logout", summary="Revoke current session and clear cookies")
def logout(
    response: Response,
    db: Session = Depends(get_db),
    session_and_user: tuple[SessionRecord, UserRecord] = Depends(require_auth_session),
) -> dict:
    sess, user = session_and_user
    sess.revoked_at = utcnow()
    db.commit()
    clear_auth_cookies(response)
    write_audit_log(
        db,
        incident_id=None,
        actor=user.email,
        action="auth_logout",
        resource="auth/logout",
        mode="auth",
    )
    return {"status": "signed_out"}


@auth_router.post("/change-password", response_model=UserOut, summary="Change current user's password")
def change_password(
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    session_and_user: tuple[SessionRecord, UserRecord] = Depends(require_auth_session),
) -> UserOut:
    sess, user = session_and_user
    if user.role == "demo":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Shared demo account password cannot be changed.",
        )
    if not verify_password(payload.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    try:
        new_pw = validate_password_policy(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    user.password_hash = hash_password(new_pw)
    user.must_change_password = False
    db.commit()
    db.refresh(user)

    # Revoke all other sessions for security
    revoke_user_sessions(db, user.id, exclude_session_id=sess.id)

    write_audit_log(
        db,
        incident_id=None,
        actor=user.email,
        action="auth_password_changed",
        resource="auth/change-password",
        mode="auth",
    )
    return _to_user_out(user)


@admin_router.get("/users", response_model=List[UserOut], summary="List all reviewer and admin accounts (admin only)")
def list_users(
    db: Session = Depends(get_db),
    _admin: UserRecord = Depends(require_admin),
) -> List[UserOut]:
    rows = db.scalars(select(UserRecord).order_by(asc(UserRecord.created_at), asc(UserRecord.id))).all()
    return [_to_user_out(r) for r in rows]


@admin_router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED, summary="Create reviewer or admin account (admin only)")
def create_user(
    payload: AdminCreateUserRequest,
    db: Session = Depends(get_db),
    admin: UserRecord = Depends(require_admin),
) -> UserOut:
    try:
        email = normalize_email(payload.email)
        temp_pw = validate_password_policy(payload.temporary_password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    existing = db.scalar(select(UserRecord).where(UserRecord.email == email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An account with email '{email}' already exists.",
        )

    user = UserRecord(
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(temp_pw),
        role=payload.role,
        job_title=(payload.job_title or "Incident Reviewer").strip() or "Incident Reviewer",
        is_active=True,
        must_change_password=True,
        created_by_user_id=admin.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    write_audit_log(
        db,
        incident_id=None,
        actor=admin.email,
        action="admin_user_created",
        resource=f"admin/users/{user.id}",
        mode="admin",
        details={"email": user.email, "role": user.role},
    )
    return _to_user_out(user)


@admin_router.patch("/users/{user_id}", response_model=UserOut, summary="Activate, deactivate, or update user account (admin only)")
def update_user(
    user_id: int,
    payload: AdminUpdateUserRequest,
    db: Session = Depends(get_db),
    admin: UserRecord = Depends(require_admin),
) -> UserOut:
    target = db.get(UserRecord, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    if target.role == "demo" and payload.role is not None and payload.role != "demo":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The dedicated read-only demo account cannot be elevated or reassigned to another role.",
        )

    if target.id == admin.id:
        if payload.is_active is False:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot deactivate your own active administrator account.",
            )
        if payload.role is not None and payload.role != "admin":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="You cannot remove administrator role from your own account.",
            )

    # Prevent disabling or demoting the last active admin
    if (payload.is_active is False or (payload.role and payload.role != "admin")) and target.role == "admin" and target.is_active:
        other_active_admins = db.scalars(
            select(UserRecord).where(
                UserRecord.role == "admin",
                UserRecord.is_active.is_(True),
                UserRecord.id != target.id,
            )
        ).all()
        if not other_active_admins:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot disable or demote the last active administrator.",
            )

    changes: dict = {}
    if payload.name is not None:
        target.name = payload.name.strip()
        changes["name"] = target.name
    if payload.job_title is not None:
        target.job_title = payload.job_title.strip() or "Incident Reviewer"
        changes["job_title"] = target.job_title
    if payload.role is not None and payload.role != target.role:
        target.role = payload.role
        changes["role"] = payload.role

    revoked_sessions = 0
    if payload.is_active is not None and payload.is_active != target.is_active:
        target.is_active = payload.is_active
        changes["is_active"] = payload.is_active
        if not target.is_active:
            revoked_sessions = revoke_user_sessions(db, target.id)

    db.commit()
    db.refresh(target)

    action = "admin_user_updated"
    if changes.get("is_active") is False:
        action = "admin_user_deactivated"
    elif changes.get("is_active") is True:
        action = "admin_user_activated"

    write_audit_log(
        db,
        incident_id=None,
        actor=admin.email,
        action=action,
        resource=f"admin/users/{target.id}",
        mode="admin",
        details={"email": target.email, "changes": changes, "revoked_sessions": revoked_sessions},
    )
    return _to_user_out(target)


@admin_router.post("/users/{user_id}/reset-password", response_model=UserOut, summary="Reset temporary password and revoke sessions (admin only)")
def admin_reset_password(
    user_id: int,
    payload: AdminResetPasswordRequest,
    db: Session = Depends(get_db),
    admin: UserRecord = Depends(require_admin),
) -> UserOut:
    target = db.get(UserRecord, user_id)
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    if target.role == "demo":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The shared demo account password cannot be reset from the admin panel.",
        )

    try:
        temp_pw = validate_password_policy(payload.temporary_password)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    target.password_hash = hash_password(temp_pw)
    target.must_change_password = True
    db.commit()
    db.refresh(target)

    revoked = revoke_user_sessions(db, target.id)
    write_audit_log(
        db,
        incident_id=None,
        actor=admin.email,
        action="admin_password_reset",
        resource=f"admin/users/{target.id}",
        mode="admin",
        details={"email": target.email, "revoked_sessions": revoked},
    )
    return _to_user_out(target)
