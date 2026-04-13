"""create chat conversations and messages tables

Revision ID: 20260407_01
Revises: 20260406_04
Create Date: 2026-04-07
"""

from alembic import op
import sqlalchemy as sa


revision = "20260407_01"
down_revision = "20260406_04"
branch_labels = None
depends_on = None


def upgrade() -> None:
  op.create_table(
    "chat_conversations",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
    sa.Column("provider", sa.String(length=20), nullable=False, server_default="glm"),
    sa.Column("title", sa.String(length=255), nullable=False),
    sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_chat_conversations_id", "chat_conversations", ["id"], unique=False)
  op.create_index("ix_chat_conversations_user_id", "chat_conversations", ["user_id"], unique=False)
  op.create_index("ix_chat_conversations_deleted_at", "chat_conversations", ["deleted_at"], unique=False)

  op.create_table(
    "chat_messages",
    sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
    sa.Column("conversation_id", sa.Integer(), sa.ForeignKey("chat_conversations.id"), nullable=False),
    sa.Column("role", sa.String(length=20), nullable=False),
    sa.Column("content", sa.Text(), nullable=False),
    sa.Column("metadata", sa.JSON(), nullable=True),
    sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
  )
  op.create_index("ix_chat_messages_id", "chat_messages", ["id"], unique=False)
  op.create_index("ix_chat_messages_conversation_id", "chat_messages", ["conversation_id"], unique=False)


def downgrade() -> None:
  op.drop_index("ix_chat_messages_conversation_id", table_name="chat_messages")
  op.drop_index("ix_chat_messages_id", table_name="chat_messages")
  op.drop_table("chat_messages")

  op.drop_index("ix_chat_conversations_deleted_at", table_name="chat_conversations")
  op.drop_index("ix_chat_conversations_user_id", table_name="chat_conversations")
  op.drop_index("ix_chat_conversations_id", table_name="chat_conversations")
  op.drop_table("chat_conversations")
