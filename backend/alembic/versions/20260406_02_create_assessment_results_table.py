"""create assessment results table

Revision ID: 20260406_02
Revises: 20260406_01
Create Date: 2026-04-06
"""

from alembic import op
import sqlalchemy as sa


revision = "20260406_02"
down_revision = "20260406_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "assessment_results",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False, unique=True),
    sa.Column("profile_json", sa.JSON(), nullable=False),
    sa.Column("estimate_json", sa.JSON(), nullable=False),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_assessment_results_id", "assessment_results", ["id"], unique=False)
  op.create_index("ix_assessment_results_user_id", "assessment_results", ["user_id"], unique=True)


def downgrade() -> None:
  op.drop_index("ix_assessment_results_user_id", table_name="assessment_results")
  op.drop_index("ix_assessment_results_id", table_name="assessment_results")
  op.drop_table("assessment_results")
