from pydantic import BaseModel, Field

from app.schemas.assessment import CEFRLevel

REWRITE_STATUS_PROCESSING = "processing"
REWRITE_STATUS_SUCCESS = "success"
REWRITE_STATUS_FAILED = "failed"
REWRITE_STAGE_COMPLETED = "completed"


class DocumentCefrEvaluation(BaseModel):
  document_cefr: CEFRLevel
  confidence: float = Field(ge=0, le=1, description="0~1 置信度")


class FullTextPayload(BaseModel):
  text: str = Field(min_length=1, description="完整英文正文")


class DocumentRewriteStartResponse(BaseModel):
  job_id: int
  status: str


class DocumentRewriteJobStatusResponse(BaseModel):
  job_id: int
  status: str
  stage: str | None = None
  error_message: str | None = None
  document_cefr: str | None = None
  user_cefr: str | None = None
  direction: str | None = None


class DocumentRestoreOriginalResponse(BaseModel):
  restored: bool


class DocumentViewSwitchResponse(BaseModel):
  switched: bool
