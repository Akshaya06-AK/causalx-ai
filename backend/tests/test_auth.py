"""Comprehensive authentication, RBAC, CSRF, session expiry, and account management tests."""

from __future__ import annotations

import sys
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.auth import digest_token, hash_password, utcnow  # noqa: E402
from app.core.config import get_settings  # noqa: E402
from app.db.database import SessionLocal, init_db  # noqa: E402
from app.db.orm import SessionRecord, UserRecord  # noqa: E402
from app.main import app  # noqa: E402


def _unique_email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}@causalx.test"


@pytest.fixture()
def admin_account():
    init_db()
    email = _unique_email("admin")
    password = "Admin-Test-Password!2026"
    with SessionLocal() as db:
        u = UserRecord(
            name="Test Admin",
            email=email,
            password_hash=hash_password(password),
            role="admin",
            job_title="Platform Administrator",
            is_active=True,
            must_change_password=False,
        )
        db.add(u)
        db.commit()
        db.refresh(u)
        uid = u.id
    try:
        yield {"id": uid, "email": email, "password": password}
    finally:
        with SessionLocal() as db:
            u = db.get(UserRecord, uid)
            if u:
                db.delete(u)
                db.commit()


def _login(client: TestClient, email: str, password: str):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_public_registration_does_not_exist():
    with TestClient(app) as c:
        res = c.post(
            "/api/auth/register",
            json={"name": "Attacker", "email": "x@example.com", "password": "Password!12345"},
        )
        assert res.status_code in {404, 405}


def test_health_is_public_and_protected_endpoints_require_auth():
    with TestClient(app) as c:
        health = c.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        for path in [
            "/api/auth/me",
            "/api/incidents",
            "/api/scenarios",
            "/api/audit-logs",
            "/api/admin/users",
        ]:
            r = c.get(path)
            assert r.status_code == 401, f"Expected 401 on {path}, got {r.status_code}"

        create_res = c.post(
            "/api/incidents",
            json={"title": "Unauth", "description": "Should fail", "category": "auto_detect", "severity": "high"},
        )
        assert create_res.status_code == 401


def test_admin_login_sets_httponly_cookie_and_never_leaks_hash(admin_account):
    settings = get_settings()
    with TestClient(app) as c:
        res = _login(c, admin_account["email"], admin_account["password"])
        assert res.status_code == 200
        body = res.json()
        assert body["user"]["email"] == admin_account["email"]
        assert body["user"]["role"] == "admin"
        assert "password_hash" not in body["user"]
        assert "password" not in body["user"]
        assert body["csrf_token"]

        set_cookies = res.headers.get_list("set-cookie")
        sess_cookie_hdr = next(h for h in set_cookies if f"{settings.session_cookie_name}=" in h)
        assert "httponly" in sess_cookie_hdr.lower()
        assert "samesite=lax" in sess_cookie_hdr.lower()


def test_invalid_password_and_unknown_email_return_401(admin_account):
    with TestClient(app) as c:
        bad_pw = _login(c, admin_account["email"], "WrongPassword!999")
        assert bad_pw.status_code == 401
        assert "invalid email or password" in bad_pw.json()["detail"].lower()

        bad_email = _login(c, _unique_email("missing"), "SomePassword!999")
        assert bad_email.status_code == 401
        assert "invalid email or password" in bad_email.json()["detail"].lower()


def test_csrf_protection_enforced_on_mutating_endpoints(admin_account):
    with TestClient(app) as c:
        res = _login(c, admin_account["email"], admin_account["password"])
        csrf = res.json()["csrf_token"]

        # Missing CSRF header must be blocked with 403
        blocked = c.post(
            "/api/admin/users",
            json={
                "name": "No CSRF",
                "email": _unique_email("nocsrf"),
                "role": "reviewer",
                "temporary_password": "TempPassword!2026",
            },
        )
        assert blocked.status_code == 403
        assert "csrf" in blocked.json()["detail"].lower()

        # Wrong CSRF header must be blocked with 403
        blocked2 = c.post(
            "/api/admin/users",
            headers={"X-CSRF-Token": "forged-token"},
            json={
                "name": "Bad CSRF",
                "email": _unique_email("badcsrf"),
                "role": "reviewer",
                "temporary_password": "TempPassword!2026",
            },
        )
        assert blocked2.status_code == 403

        # Valid CSRF header succeeds
        ok_email = _unique_email("withcsrf")
        ok = c.post(
            "/api/admin/users",
            headers={"X-CSRF-Token": csrf},
            json={
                "name": "Valid CSRF Reviewer",
                "email": ok_email,
                "role": "reviewer",
                "temporary_password": "TempPassword!2026",
            },
        )
        assert ok.status_code == 201
        created_id = ok.json()["id"]
        with SessionLocal() as db:
            u = db.get(UserRecord, created_id)
            if u:
                db.delete(u)
                db.commit()


def test_admin_creates_reviewer_rbac_and_disabled_account_flow(admin_account):
    rev_email = _unique_email("reviewer")
    rev_pw = "Reviewer-Temp!2026"
    created_id = None
    try:
        # 1. Admin creates reviewer
        with TestClient(app) as admin_client:
            login_res = _login(admin_client, admin_account["email"], admin_account["password"])
            csrf = login_res.json()["csrf_token"]
            hdr = {"X-CSRF-Token": csrf}

            create_res = admin_client.post(
                "/api/admin/users",
                headers=hdr,
                json={
                    "name": "Priya Reviewer",
                    "email": rev_email,
                    "role": "reviewer",
                    "job_title": "SRE Reviewer",
                    "temporary_password": rev_pw,
                },
            )
            assert create_res.status_code == 201
            created = create_res.json()
            created_id = created["id"]
            assert created["email"] == rev_email
            assert created["role"] == "reviewer"
            assert created["is_active"] is True
            assert created["must_change_password"] is True
            assert "password_hash" not in created
            assert "temporary_password" not in created

            # Admin cannot deactivate themselves
            self_off = admin_client.patch(
                f"/api/admin/users/{admin_account['id']}",
                headers=hdr,
                json={"is_active": False},
            )
            assert self_off.status_code == 400

            # List accounts returns reviewer without password hash
            list_res = admin_client.get("/api/admin/users")
            assert list_res.status_code == 200
            for acct in list_res.json():
                assert "password_hash" not in acct
                assert "password" not in acct

        # 2. Reviewer logs in, can read workspace, CANNOT access admin routes
        with TestClient(app) as rev_client:
            rev_login = _login(rev_client, rev_email, rev_pw)
            assert rev_login.status_code == 200
            rev_csrf = rev_login.json()["csrf_token"]
            assert rev_login.json()["user"]["role"] == "reviewer"

            assert rev_client.get("/api/incidents").status_code == 200
            assert rev_client.get("/api/admin/users").status_code == 403
            denied_create = rev_client.post(
                "/api/admin/users",
                headers={"X-CSRF-Token": rev_csrf},
                json={
                    "name": "Unauthorized",
                    "email": _unique_email("unauth"),
                    "role": "reviewer",
                    "temporary_password": "TempPassword!2026",
                },
            )
            assert denied_create.status_code == 403

            # 3. Admin deactivates reviewer -> active session is immediately revoked!
            with TestClient(app) as admin_client:
                a_login = _login(admin_client, admin_account["email"], admin_account["password"])
                a_hdr = {"X-CSRF-Token": a_login.json()["csrf_token"]}
                off_res = admin_client.patch(
                    f"/api/admin/users/{created_id}",
                    headers=a_hdr,
                    json={"is_active": False},
                )
                assert off_res.status_code == 200
                assert off_res.json()["is_active"] is False

            # Existing reviewer session is revoked (401)
            assert rev_client.get("/api/auth/me").status_code == 401

        # 4. Disabled account login returns explicit 403 message
        with TestClient(app) as disabled_client:
            dis_res = _login(disabled_client, rev_email, rev_pw)
            assert dis_res.status_code == 403
            assert "disabled" in dis_res.json()["detail"].lower()

            # Wrong password on disabled account still returns 401 (prevents status probing)
            dis_bad = _login(disabled_client, rev_email, "WrongPassword!123")
            assert dis_bad.status_code == 401
    finally:
        if created_id is not None:
            with SessionLocal() as db:
                u = db.get(UserRecord, created_id)
                if u:
                    db.delete(u)
                    db.commit()


def test_session_expiry_and_logout(admin_account):
    settings = get_settings()
    with TestClient(app) as c:
        login_res = _login(c, admin_account["email"], admin_account["password"])
        csrf = login_res.json()["csrf_token"]
        raw_token = c.cookies.get(settings.session_cookie_name)
        assert raw_token

        # Expire session directly in DB
        with SessionLocal() as db:
            sess = db.scalar(select(SessionRecord).where(SessionRecord.token_hash == digest_token(raw_token)))
            assert sess is not None
            sess.expires_at = utcnow() - timedelta(minutes=5)
            db.commit()

        exp_res = c.get("/api/auth/me")
        assert exp_res.status_code == 401
        assert "expired" in exp_res.json()["detail"].lower()

        # Login again and test clean logout
        login2 = _login(c, admin_account["email"], admin_account["password"])
        assert login2.status_code == 200
        csrf2 = login2.json()["csrf_token"]

        logout_res = c.post("/api/auth/logout", headers={"X-CSRF-Token": csrf2})
        assert logout_res.status_code == 200
        assert c.get("/api/auth/me").status_code == 401


def test_change_password_flow(admin_account):
    new_pw = "Brand-New-Strong-Pass!2026"
    with TestClient(app) as c1:
        r1 = _login(c1, admin_account["email"], admin_account["password"])
        csrf1 = r1.json()["csrf_token"]

        with TestClient(app) as c2:
            r2 = _login(c2, admin_account["email"], admin_account["password"])
            assert r2.status_code == 200

            # Change password in c1 -> revokes c2 session
            chg = c1.post(
                "/api/auth/change-password",
                headers={"X-CSRF-Token": csrf1},
                json={"current_password": admin_account["password"], "new_password": new_pw},
            )
            assert chg.status_code == 200
            assert chg.json()["must_change_password"] is False
            assert c2.get("/api/auth/me").status_code == 401

        # Old password fails, new password succeeds
        with TestClient(app) as c3:
            assert _login(c3, admin_account["email"], admin_account["password"]).status_code == 401
            assert _login(c3, admin_account["email"], new_pw).status_code == 200


def test_demo_account_login_strictly_read_only_and_cannot_elevate(admin_account):
    from app.core.auth import ensure_demo_account

    settings = get_settings()
    with SessionLocal() as db:
        demo_user = ensure_demo_account(db)
        assert demo_user is not None
        assert demo_user.role == "demo"
        assert demo_user.password_hash.startswith("$argon2")
        demo_id = demo_user.id

    # 1. Demo logs in with real backend auth (HttpOnly cookie + CSRF)
    with TestClient(app) as demo_client:
        res = _login(demo_client, settings.demo_account_email, settings.demo_account_password)
        assert res.status_code == 200
        body = res.json()
        assert body["user"]["email"] == settings.demo_account_email
        assert body["user"]["role"] == "demo"
        assert "password_hash" not in body["user"]
        assert "password" not in body["user"]
        demo_hdr = {"X-CSRF-Token": body["csrf_token"]}

        # Read-only endpoints succeed
        assert demo_client.get("/api/auth/me").status_code == 200
        assert demo_client.get("/api/incidents").status_code == 200
        assert demo_client.get("/api/scenarios").status_code == 200
        assert demo_client.get("/api/audit-logs").status_code == 200

        # ALL admin endpoints blocked with 403
        assert demo_client.get("/api/admin/users").status_code == 403
        assert demo_client.post(
            "/api/admin/users",
            headers=demo_hdr,
            json={
                "name": "Evil",
                "email": _unique_email("evil"),
                "role": "admin",
                "temporary_password": "EvilPassword!2026",
            },
        ).status_code == 403
        assert demo_client.patch(
            f"/api/admin/users/{demo_id}",
            headers=demo_hdr,
            json={"role": "admin"},
        ).status_code == 403

        # Password change blocked with 403
        assert demo_client.post(
            "/api/auth/change-password",
            headers=demo_hdr,
            json={
                "current_password": settings.demo_account_password,
                "new_password": "NewDemoPassword!2026",
            },
        ).status_code == 403

        # ALL write/mutation operational endpoints blocked with 403
        assert demo_client.post(
            "/api/incidents",
            headers=demo_hdr,
            json={
                "title": "Demo Write Attempt",
                "description": "Should be blocked",
                "category": "auto_detect",
                "severity": "high",
            },
        ).status_code == 403
        assert demo_client.post(
            "/api/scenarios/upload",
            headers=demo_hdr,
            files={"file": ("x.json", b'{"scenario_id":"demo_hack"}', "application/json")},
        ).status_code == 403
        assert demo_client.post(
            "/api/incidents/INC-FAKE/investigate",
            headers=demo_hdr,
        ).status_code == 403
        assert demo_client.post(
            "/api/incidents/INC-FAKE/approval",
            headers=demo_hdr,
            json={"decision": "approved", "reviewer": "Demo", "comments": "No"},
        ).status_code == 403

        # Logout works cleanly for demo user
        assert demo_client.post("/api/auth/logout", headers=demo_hdr).status_code == 200
        assert demo_client.get("/api/auth/me").status_code == 401

    # 2. Personal admin CANNOT elevate demo account role or reset demo password via admin endpoints
    with TestClient(app) as admin_client:
        a_login = _login(admin_client, admin_account["email"], admin_account["password"])
        assert a_login.status_code == 200
        a_hdr = {"X-CSRF-Token": a_login.json()["csrf_token"]}
        assert admin_client.patch(
            f"/api/admin/users/{demo_id}",
            headers=a_hdr,
            json={"role": "admin"},
        ).status_code == 403
        assert admin_client.post(
            f"/api/admin/users/{demo_id}/reset-password",
            headers=a_hdr,
            json={"temporary_password": "ResetPassword!2026"},
        ).status_code == 403
        # Personal admin still retains full admin access
        assert admin_client.get("/api/admin/users").status_code == 200


def test_demo_account_auto_disabled_in_production(admin_account, monkeypatch):
    from app.core.auth import ensure_demo_account

    settings = get_settings()
    # Ensure demo row exists from dev environment first
    with SessionLocal() as db:
        demo_user = ensure_demo_account(db)
        assert demo_user is not None

    # Open an active demo session in dev mode
    with TestClient(app) as demo_client:
        login_res = _login(demo_client, settings.demo_account_email, settings.demo_account_password)
        assert login_res.status_code == 200

        # Flip to production EVEN WITH CAUSALX_ENABLE_DEMO_ACCOUNT explicitly true!
        monkeypatch.setattr(settings, "env", "production")
        monkeypatch.setattr(settings, "demo_account_enabled_raw", "true")

        assert settings.is_production is True
        assert settings.demo_account_enabled is False

        # Provisioning must refuse and revoke existing active demo sessions
        with SessionLocal() as db:
            assert ensure_demo_account(db) is None

        # Existing demo session must be blocked
        assert demo_client.get("/api/auth/me").status_code in {401, 403}

        # New demo login attempt must be blocked with 403
        blocked_login = _login(demo_client, settings.demo_account_email, settings.demo_account_password)
        assert blocked_login.status_code == 403
        assert "production" in blocked_login.json()["detail"].lower()

        # Personal admin login must STILL work in production!
        with TestClient(app) as admin_client:
            monkeypatch.setattr(settings, "cookie_secure_raw", "false")
            admin_login = _login(admin_client, admin_account["email"], admin_account["password"])
            assert admin_login.status_code == 200
            assert admin_login.json()["user"]["role"] == "admin"
            assert admin_client.get("/api/admin/users").status_code == 200


def test_demo_credentials_not_returned_in_public_or_auth_responses():
    settings = get_settings()
    with TestClient(app) as c:
        health_text = c.get("/api/health").text
        assert settings.demo_account_password not in health_text
        assert "password_hash" not in health_text

        login_res = _login(c, settings.demo_account_email, settings.demo_account_password)
        assert login_res.status_code == 200
        assert settings.demo_account_password not in login_res.text
        assert "$argon2" not in login_res.text
        assert "password_hash" not in login_res.text

        me_res = c.get("/api/auth/me")
        assert me_res.status_code == 200
        assert settings.demo_account_password not in me_res.text
        assert "$argon2" not in me_res.text
        assert "password_hash" not in me_res.text
