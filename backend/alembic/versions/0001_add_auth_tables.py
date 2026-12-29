"""Add users and auth_sessions tables (and core schema baseline if absent).

Revision ID: 0001_add_auth_tables
Revises:
Create Date: 2026-12-29
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0001_add_auth_tables"
down_revision = None
branch_labels = None
depends_on = None


def _table_names() -> set[str]:
    bind = op.get_bind()
    return set(sa.inspect(bind).get_table_names())


def upgrade() -> None:
    existing = _table_names()

    # Core tables created only if upgrading a brand-new database
    if "incidents" not in existing:
        op.create_table(
            "incidents",
            sa.Column("incident_id", sa.String(length=64), primary_key=True),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("category", sa.String(length=64), default="auto_detect"),
            sa.Column("severity", sa.String(length=32), default="high"),
            sa.Column("scenario_id", sa.String(length=128), nullable=True),
            sa.Column("status", sa.String(length=32), default="created"),
            sa.Column("incident_type", sa.String(length=64), nullable=True),
            sa.Column("is_false_positive", sa.Boolean(), default=False),
            sa.Column("confidence", sa.Float(), nullable=True),
            sa.Column("approval_status", sa.String(length=32), default="pending"),
            sa.Column("reasoning_mode", sa.String(length=64), default="deterministic_local"),
            sa.Column("custom_dataset", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        )

    if "audit_logs" not in existing:
        op.create_table(
            "audit_logs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("incident_id", sa.String(length=64), nullable=True),
            sa.Column("actor", sa.String(length=128), nullable=False),
            sa.Column("action", sa.String(length=128), nullable=False),
            sa.Column("resource", sa.String(length=255), nullable=False),
            sa.Column("mode", sa.String(length=32), default="read_only"),
            sa.Column("details", sa.JSON(), nullable=True),
            sa.Column("timestamp", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_audit_logs_incident_id", "audit_logs", ["incident_id"])

    if "users" not in existing:
        op.create_table(
            "users",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("name", sa.String(length=128), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False, unique=True),
            sa.Column("password_hash", sa.String(length=512), nullable=False),
            sa.Column("role", sa.String(length=32), nullable=False, server_default="reviewer"),
            sa.Column("job_title", sa.String(length=128), nullable=True, server_default="Incident Reviewer"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("must_change_password", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_by_user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_users_email", "users", ["email"], unique=True)

    if "auth_sessions" not in existing:
        op.create_table(
            "auth_sessions",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("token_hash", sa.String(length=64), nullable=False, unique=True),
            sa.Column("csrf_token_hash", sa.String(length=64), nullable=False),
            sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("ip_address", sa.String(length=64), nullable=True),
            sa.Column("user_agent", sa.String(length=255), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_auth_sessions_token_hash", "auth_sessions", ["token_hash"], unique=True)
        op.create_index("ix_auth_sessions_user_id", "auth_sessions", ["user_id"])
        op.create_index("ix_auth_sessions_expires_at", "auth_sessions", ["expires_at"])


def downgrade() -> None:
    existing = _table_names()
    if "auth_sessions" in existing:
        op.drop_table("auth_sessions")
    if "users" in existing:
        op.drop_table("users")
