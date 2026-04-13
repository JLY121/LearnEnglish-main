"""create document_rewrite_jobs table

Revision ID: 20260406_04
Revises: 20260406_03
Create Date: 2026-04-06
"""

from alembic import op
import sqlalchemy as sa


revision = "20260406_04"
down_revision = "20260406_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "document_rewrite_jobs",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("task_id", sa.Integer(), sa.ForeignKey("document_tasks.id", ondelete="CASCADE"), nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
    sa.Column("status", sa.String(length=20), nullable=False, server_default="processing"),
    sa.Column("stage", sa.String(length=40), nullable=True),
    sa.Column("error_message", sa.Text(), nullable=True),
    sa.Column("document_cefr", sa.String(length=8), nullable=True),
    sa.Column("user_cefr", sa.String(length=8), nullable=True),
    sa.Column("direction", sa.String(length=16), nullable=True),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_document_rewrite_jobs_id", "document_rewrite_jobs", ["id"], unique=False)
  op.create_index("ix_document_rewrite_jobs_task_id", "document_rewrite_jobs", ["task_id"], unique=False)
  op.create_index("ix_document_rewrite_jobs_user_id", "document_rewrite_jobs", ["user_id"], unique=False)


def downgrade() -> None:
  op.drop_index("ix_document_rewrite_jobs_user_id", table_name="document_rewrite_jobs")
  op.drop_index("ix_document_rewrite_jobs_task_id", table_name="document_rewrite_jobs")
  op.drop_index("ix_document_rewrite_jobs_id", table_name="document_rewrite_jobs")
  op.drop_table("document_rewrite_jobs")
