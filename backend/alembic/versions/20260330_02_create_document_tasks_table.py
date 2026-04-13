"""create document tasks table

Revision ID: 20260330_02
Revises: 20260330_01
Create Date: 2026-03-30
"""

from alembic import op
import sqlalchemy as sa


revision = "20260330_02"
down_revision = "20260330_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "document_tasks",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
    sa.Column("title", sa.String(length=255), nullable=False),
    sa.Column("source_type", sa.String(length=20), nullable=False),
    sa.Column("file_name", sa.String(length=255), nullable=True),
    sa.Column("minio_object_key", sa.String(length=500), nullable=True),
    sa.Column("status", sa.String(length=30), nullable=False),
    sa.Column("error_message", sa.Text(), nullable=True),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_document_tasks_id", "document_tasks", ["id"], unique=False)
  op.create_index("ix_document_tasks_user_id", "document_tasks", ["user_id"], unique=False)
  op.create_index("ix_document_tasks_status", "document_tasks", ["status"], unique=False)


def downgrade() -> None:
  op.drop_index("ix_document_tasks_status", table_name="document_tasks")
  op.drop_index("ix_document_tasks_user_id", table_name="document_tasks")
  op.drop_index("ix_document_tasks_id", table_name="document_tasks")
  op.drop_table("document_tasks")

