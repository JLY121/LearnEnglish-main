from pydantic import BaseModel


class LearningItemResponse(BaseModel):
  id: int
  title: str
  preview: str | None = None
  progress: int
  current_task_id: int | None = None


class LearningItemCreateRequest(BaseModel):
  title: str


class LearningItemRenameRequest(BaseModel):
  title: str


class LearningContentResponse(BaseModel):
  id: int
  title: str
  content: str
  progress: int

