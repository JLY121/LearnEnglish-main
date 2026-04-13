from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class DocumentTask(Base):
  __tablename__ = "document_tasks"

  id: Mapped[int] = mapped_column(primary_key=True, index=True)
  user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True, nullable=False)
  session_id: Mapped[int | None] = mapped_column(ForeignKey("learning_sessions.id"), index=True, nullable=True)
  title: Mapped[str] = mapped_column(String(255), nullable=False)
  source_type: Mapped[str] = mapped_column(String(20), nullable=False)
  file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
  minio_object_key: Mapped[str | None] = mapped_column(String(500), nullable=True)
  status: Mapped[str] = mapped_column(String(30), nullable=False, default="processing")
  error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
  created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
  updated_at: Mapped[datetime] = mapped_column(
    DateTime(timezone=True),
    server_default=func.now(),
    onupdate=func.now(),
    nullable=False,
  )

  session = relationship("LearningSession", back_populates="document_tasks")

