from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class ChatMessage(Base):
  __tablename__ = "chat_messages"

  id: Mapped[int] = mapped_column(primary_key=True, index=True)
  conversation_id: Mapped[int] = mapped_column(ForeignKey("chat_conversations.id"), index=True, nullable=False)
  role: Mapped[str] = mapped_column(String(20), nullable=False)
  content: Mapped[str] = mapped_column(Text, nullable=False)
  meta_info: Mapped[dict[str, Any] | None] = mapped_column("metadata", JSON, nullable=True)
  created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)

  conversation = relationship("ChatConversation", back_populates="messages")
