"""create user_profiles table

Revision ID: 20260406_03
Revises: 20260406_02
Create Date: 2026-04-06
"""

from alembic import op
import sqlalchemy as sa


revision = "20260406_03"
down_revision = "20260406_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "user_profiles",
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    sa.Column("education", sa.String(length=120), nullable=False),
    sa.Column("english_background", sa.String(length=200), nullable=False),
    sa.Column("english_ability_description", sa.Text(), nullable=True),
    sa.Column("learning_goals", sa.Text(), nullable=True),
    sa.Column("reading_preferences", sa.JSON(), nullable=False),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.PrimaryKeyConstraint("user_id"),
  )
  op.create_index("ix_user_profiles_user_id", "user_profiles", ["user_id"], unique=True)


def downgrade() -> None:
  op.drop_index("ix_user_profiles_user_id", table_name="user_profiles")
  op.drop_table("user_profiles")
