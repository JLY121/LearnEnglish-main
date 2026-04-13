"""create learning sessions and link document tasks

Revision ID: 20260331_01
Revises: 20260330_02
Create Date: 2026-03-31
"""

from alembic import op
import sqlalchemy as sa


revision = "20260331_01"
down_revision = "20260330_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "learning_sessions",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
    sa.Column("title", sa.String(length=255), nullable=False),
    sa.Column("preview", sa.Text(), nullable=True),
    sa.Column("status", sa.String(length=30), nullable=False, server_default="未开始"),
    sa.Column("current_task_id", sa.Integer(), nullable=True),
    sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_learning_sessions_id", "learning_sessions", ["id"], unique=False)
  op.create_index("ix_learning_sessions_user_id", "learning_sessions", ["user_id"], unique=False)
  op.create_index("ix_learning_sessions_current_task_id", "learning_sessions", ["current_task_id"], unique=False)
  op.create_index("ix_learning_sessions_deleted_at", "learning_sessions", ["deleted_at"], unique=False)

  op.add_column("document_tasks", sa.Column("session_id", sa.Integer(), nullable=True))
  op.create_foreign_key(
    "fk_document_tasks_session_id_learning_sessions",
    "document_tasks",
    "learning_sessions",
    ["session_id"],
    ["id"],
  )
  op.create_index("ix_document_tasks_session_id", "document_tasks", ["session_id"], unique=False)


def downgrade() -> None:
  op.drop_index("ix_document_tasks_session_id", table_name="document_tasks")
  op.drop_constraint("fk_document_tasks_session_id_learning_sessions", "document_tasks", type_="foreignkey")
  op.drop_column("document_tasks", "session_id")

  op.drop_index("ix_learning_sessions_deleted_at", table_name="learning_sessions")
  op.drop_index("ix_learning_sessions_current_task_id", table_name="learning_sessions")
  op.drop_index("ix_learning_sessions_user_id", table_name="learning_sessions")
  op.drop_index("ix_learning_sessions_id", table_name="learning_sessions")
  op.drop_table("learning_sessions")
