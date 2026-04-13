from datetime import datetime
from typing import Any

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserProfileRecord(Base):
  """用户可编辑的学习档案（与评估表单字段对齐，独立于 assessment_results 快照）。"""

  __tablename__ = "user_profiles"

  user_id: Mapped[int] = mapped_column(
    Integer,
    ForeignKey("users.id", ondelete="CASCADE"),
    primary_key=True,
    index=True,
  )
  education: Mapped[str] = mapped_column(String(120), nullable=False, default="")
  english_background: Mapped[str] = mapped_column(String(200), nullable=False, default="")
  english_ability_description: Mapped[str | None] = mapped_column(Text, nullable=True)
  learning_goals: Mapped[str | None] = mapped_column(Text, nullable=True)
  reading_preferences: Mapped[list[Any]] = mapped_column(JSON, nullable=False, default=list)

  created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
  updated_at: Mapped[datetime] = mapped_column(
    DateTime(timezone=True),
    nullable=False,
    server_default=func.now(),
    onupdate=func.now(),
  )
