from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.user_profile import UserLearningProfilePayload


CEFRLevel = Literal["A1", "A2", "B1", "B2", "C1", "C2"]


class AssessmentInputs(BaseModel):
  """仅用于英语水平评估 LLM 的三项输入（不含学习目标与阅读偏好）。"""

  education: str = Field(min_length=1, max_length=120)
  english_background: str = Field(min_length=1, max_length=200)
  english_ability_description: str | None = Field(default=None, max_length=4000)

  @classmethod
  def from_profile(cls, profile: "UserProfilePayload") -> "AssessmentInputs":
    desc = profile.english_ability_description
    if isinstance(desc, str) and not desc.strip():
      desc = None
    return cls(
      education=profile.education,
      english_background=profile.english_background,
      english_ability_description=desc,
    )


class UserProfilePayload(UserLearningProfilePayload):
  """评估请求中的完整用户画像；其中仅 AssessmentInputs 参与 LLM 评估。"""


class EstimateMetrics(BaseModel):
  """第二段结构化输出（不含长文，长文由流式第一段拼接）。"""

  estimated_cefr: CEFRLevel
  confidence: float = Field(ge=0.0, le=1.0)
  recommended_start_level: CEFRLevel


class EstimateResult(BaseModel):
  estimated_cefr: CEFRLevel
  confidence: float = Field(ge=0.0, le=1.0)
  reasoning_summary: str = Field(min_length=1)
  recommended_start_level: CEFRLevel


class AssessmentEstimateRequest(BaseModel):
  profile: UserProfilePayload


class AssessmentEstimateResponse(BaseModel):
  estimate: EstimateResult
  message: str


class AssessmentLatestResponse(BaseModel):
  profile: UserProfilePayload
  estimate: EstimateResult
  message: str
