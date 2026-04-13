"""create assessment session and answers tables

Revision ID: 20260405_01
Revises: 20260331_01
Create Date: 2026-04-05
"""

from alembic import op
import sqlalchemy as sa


revision = "20260405_01"
down_revision = "20260331_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "assessment_sessions",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
    sa.Column("phase", sa.String(length=20), nullable=False, server_default="estimated"),
    sa.Column("current_level", sa.String(length=4), nullable=False, server_default="A1"),
    sa.Column("profile_json", sa.JSON(), nullable=False),
    sa.Column("estimate_json", sa.JSON(), nullable=False),
    sa.Column("vocab_state_json", sa.JSON(), nullable=False),
    sa.Column("reading_state_json", sa.JSON(), nullable=False),
    sa.Column("final_report_json", sa.JSON(), nullable=True),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_assessment_sessions_id", "assessment_sessions", ["id"], unique=False)
  op.create_index("ix_assessment_sessions_user_id", "assessment_sessions", ["user_id"], unique=False)

  op.create_table(
    "assessment_answers",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("session_id", sa.Integer(), sa.ForeignKey("assessment_sessions.id"), nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
    sa.Column("phase", sa.String(length=20), nullable=False),
    sa.Column("question_id", sa.String(length=64), nullable=False),
    sa.Column("question_level", sa.String(length=4), nullable=False),
    sa.Column("selected_option_id", sa.String(length=10), nullable=False),
    sa.Column("correct_option_id", sa.String(length=10), nullable=False),
    sa.Column("is_correct", sa.Boolean(), nullable=False),
    sa.Column("question_payload_json", sa.JSON(), nullable=False),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_assessment_answers_id", "assessment_answers", ["id"], unique=False)
  op.create_index("ix_assessment_answers_session_id", "assessment_answers", ["session_id"], unique=False)
  op.create_index("ix_assessment_answers_user_id", "assessment_answers", ["user_id"], unique=False)
  op.create_index("ix_assessment_answers_question_id", "assessment_answers", ["question_id"], unique=False)


def downgrade() -> None:
  op.drop_index("ix_assessment_answers_question_id", table_name="assessment_answers")
  op.drop_index("ix_assessment_answers_user_id", table_name="assessment_answers")
  op.drop_index("ix_assessment_answers_session_id", table_name="assessment_answers")
  op.drop_index("ix_assessment_answers_id", table_name="assessment_answers")
  op.drop_table("assessment_answers")

  op.drop_index("ix_assessment_sessions_user_id", table_name="assessment_sessions")
  op.drop_index("ix_assessment_sessions_id", table_name="assessment_sessions")
  op.drop_table("assessment_sessions")
