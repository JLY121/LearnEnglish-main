from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


ChatProvider = Literal["glm", "kimi"]
ChatRole = Literal["user", "assistant", "system"]


class ChatConversationCreateRequest(BaseModel):
  message: str = Field(min_length=1, max_length=8000)
  provider: ChatProvider = "glm"


class ChatMessageCreateRequest(BaseModel):
  message: str = Field(min_length=1, max_length=8000)
  provider: ChatProvider | None = None


class ChatMessageResponse(BaseModel):
  id: int
  role: ChatRole
  content: str
  created_at: datetime


class ChatConversationResponse(BaseModel):
  id: int
  provider: ChatProvider
  title: str
  created_at: datetime
  updated_at: datetime
  messages: list[ChatMessageResponse]


class ChatProviderOption(BaseModel):
  provider: ChatProvider
  label: str
  model: str
  enabled: bool


class ChatConvertToLearningResponse(BaseModel):
  task_id: int
  learning_item_id: int
  status: str
