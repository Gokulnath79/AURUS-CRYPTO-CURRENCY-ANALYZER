"""Initial market metrics and auth schema.

Revision ID: 20260523_0001
Revises:
Create Date: 2026-05-23
"""
from __future__ import annotations

from alembic import op

revision = "20260523_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS timescaledb")
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS market_metrics (
            time TIMESTAMPTZ NOT NULL,
            symbol TEXT NOT NULL,
            metric_name TEXT NOT NULL,
            metric_value DOUBLE PRECISION NOT NULL,
            metric_context JSONB NOT NULL DEFAULT '{}'::jsonb
        )
        """
    )
    op.execute("SELECT create_hypertable('market_metrics', 'time', if_not_exists => TRUE)")
    op.execute(
        """
        CREATE INDEX IF NOT EXISTS idx_market_metrics_symbol_time
        ON market_metrics (symbol, time DESC)
        """
    )
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            id BIGSERIAL PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            hashed_password TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email)")


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS idx_users_email")
    op.execute("DROP TABLE IF EXISTS users")
    op.execute("DROP INDEX IF EXISTS idx_market_metrics_symbol_time")
    op.execute("DROP TABLE IF EXISTS market_metrics")
