"""Safe CLI for bootstrapping the initial administrator or listing accounts.

Usage (from backend/):
    python scripts/manage_users.py create-admin
    python scripts/manage_users.py list

Non-interactive usage (via environment variables — never pass passwords in CLI args):
    $env:CAUSALX_BOOTSTRAP_ADMIN_NAME = "Platform Admin"
    $env:CAUSALX_BOOTSTRAP_ADMIN_EMAIL = "admin@example.com"
    $env:CAUSALX_BOOTSTRAP_ADMIN_PASSWORD = "<strong-password>"
    python scripts/manage_users.py create-admin --from-env
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import asc, select  # noqa: E402

from app.core.auth import ensure_demo_account, hash_password, normalize_email, validate_password_policy  # noqa: E402
from app.db.database import SessionLocal, init_db  # noqa: E402
from app.db.orm import UserRecord  # noqa: E402


def cmd_create_admin(from_env: bool) -> int:
    init_db()
    if from_env:
        name = os.getenv("CAUSALX_BOOTSTRAP_ADMIN_NAME", "Platform Administrator").strip()
        raw_email = os.getenv("CAUSALX_BOOTSTRAP_ADMIN_EMAIL", "").strip()
        password = os.getenv("CAUSALX_BOOTSTRAP_ADMIN_PASSWORD", "")
        if not raw_email or not password:
            print(
                "ERROR: Set CAUSALX_BOOTSTRAP_ADMIN_EMAIL and CAUSALX_BOOTSTRAP_ADMIN_PASSWORD first.",
                file=sys.stderr,
            )
            return 1
    else:
        name = input("Admin Display Name [Platform Administrator]: ").strip() or "Platform Administrator"
        raw_email = input("Admin Email: ").strip()
        password = getpass.getpass("Admin Password (min 10 chars): ")
        confirm = getpass.getpass("Confirm Password: ")
        if password != confirm:
            print("ERROR: Passwords do not match.", file=sys.stderr)
            return 1

    try:
        email = normalize_email(raw_email)
        validate_password_policy(password)
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    with SessionLocal() as db:
        existing = db.scalar(select(UserRecord).where(UserRecord.email == email))
        if existing:
            print(f"ABORT: Account '{email}' already exists (role={existing.role}, active={existing.is_active}).")
            return 1

        user = UserRecord(
            name=name,
            email=email,
            password_hash=hash_password(password),
            role="admin",
            job_title="Platform Administrator",
            is_active=True,
            must_change_password=False,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        print(f"SUCCESS: Created admin account id={user.id} email={user.email}")
    return 0


def cmd_list() -> int:
    init_db()
    with SessionLocal() as db:
        rows = db.scalars(select(UserRecord).order_by(asc(UserRecord.id))).all()
        if not rows:
            print("No accounts found. Run 'python scripts/manage_users.py create-admin' to bootstrap.")
            return 0
        print(f"{'ID':<4} {'ROLE':<10} {'ACTIVE':<8} {'EMAIL':<32} NAME")
        print("-" * 78)
        for u in rows:
            print(f"{u.id:<4} {u.role:<10} {str(u.is_active):<8} {u.email:<32} {u.name}")
    return 0


def cmd_ensure_demo() -> int:
    init_db()
    with SessionLocal() as db:
        u = ensure_demo_account(db)
        if not u:
            print("Demo account disabled or skipped.")
            return 0
        print(f"READY: Demo account id={u.id} email={u.email} role={u.role} active={u.is_active}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="CausalX AI Account Management CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_create = sub.add_parser("create-admin", help="Bootstrap an administrator account securely")
    p_create.add_argument("--from-env", action="store_true", help="Read CAUSALX_BOOTSTRAP_ADMIN_* environment variables")

    sub.add_parser("ensure-demo", help="Provision the shared read-only demo account (Argon2id hashed)")
    sub.add_parser("list", help="List existing user accounts (never displays passwords or hashes)")

    args = parser.parse_args()
    if args.command == "create-admin":
        return cmd_create_admin(from_env=args.from_env)
    if args.command == "ensure-demo":
        return cmd_ensure_demo()
    if args.command == "list":
        return cmd_list()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
