"""create users table

Revision ID: 20260330_01
Revises:
Create Date: 2026-03-30
"""

from alembic import op
import sqlalchemy as sa


revision = "20260330_01"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "users",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("username", sa.String(length=50), nullable=False),
    sa.Column("email", sa.String(length=255), nullable=False),
    sa.Column("hashed_password", sa.String(length=255), nullable=False),
  )
  op.create_index("ix_users_id", "users", ["id"], unique=False)
  op.create_index("ix_users_username", "users", ["username"], unique=True)
  op.create_index("ix_users_email", "users", ["email"], unique=True)


def downgrade() -> None:
  op.drop_index("ix_users_email", table_name="users")
  op.drop_index("ix_users_username", table_name="users")
  op.drop_index("ix_users_id", table_name="users")
  op.drop_table("users")

