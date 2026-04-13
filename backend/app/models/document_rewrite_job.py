from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class DocumentRewriteJob(Base):
  __tablename__ = "document_rewrite_jobs"

  id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
  task_id: Mapped[int] = mapped_column(ForeignKey("document_tasks.id", ondelete="CASCADE"), index=True, nullable=False)
  user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
  status: Mapped[str] = mapped_column(String(20), nullable=False, default="processing")
  stage: Mapped[str | None] = mapped_column(String(40), nullable=True)
  error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
  document_cefr: Mapped[str | None] = mapped_column(String(8), nullable=True)
  user_cefr: Mapped[str | None] = mapped_column(String(8), nullable=True)
  direction: Mapped[str | None] = mapped_column(String(16), nullable=True)
  created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
  updated_at: Mapped[datetime] = mapped_column(
    DateTime(timezone=True),
    server_default=func.now(),
    onupdate=func.now(),
    nullable=False,
  )
