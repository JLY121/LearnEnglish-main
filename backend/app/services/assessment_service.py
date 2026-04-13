import json
from collections.abc import Iterator
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.agents.assessment_graph import (
  build_narrative_messages,
  run_assessment_graph,
  run_metrics_phase,
)
from app.models.assessment_result import AssessmentResult
from app.schemas.assessment import (
  AssessmentInputs,
  AssessmentEstimateResponse,
  AssessmentLatestResponse,
  EstimateResult,
  UserProfilePayload,
)
from app.services.llm_client import LLMClient
from app.services.user_profile_service import upsert_user_learning_profile


def _sse_data(obj: dict[str, Any]) -> str:
  return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"


def _migration_hint_message(exc: Exception) -> str:
  text = str(exc)
  if "doesn't exist" in text or "1146" in text:
    return (
      "数据库缺少 user_profiles 等表，请先在后端执行数据库迁移："
      "在项目 backend 目录运行 `alembic upgrade head`（Docker 环境可执行 "
      "`docker compose exec backend alembic upgrade head`），然后重试。"
    )
  return f"数据库错误: {text}"


class AssessmentService:
  def __init__(self) -> None:
    self.llm_client = LLMClient()

  def estimate(self, *, profile: UserProfilePayload, user_id: int, db: Session) -> AssessmentEstimateResponse:
    try:
      upsert_user_learning_profile(db, user_id, profile)
    except SQLAlchemyError as exc:
      raise ValueError(_migration_hint_message(exc)) from exc
    inputs = AssessmentInputs.from_profile(profile)
    estimate_payload = run_assessment_graph(
      operation="estimate",
      payload=inputs.model_dump(exclude_none=True),
      llm_client=self.llm_client,
    )
    estimate = EstimateResult.model_validate(estimate_payload)
    self._save_latest_result(db=db, user_id=user_id, profile=profile, estimate=estimate)
    return AssessmentEstimateResponse(
      estimate=estimate,
      message="已完成英语水平预估。",
    )

  def estimate_stream(self, *, profile: UserProfilePayload, user_id: int, db: Session) -> Iterator[str]:
    try:
      upsert_user_learning_profile(db, user_id, profile)
      inputs = AssessmentInputs.from_profile(profile)
      messages = build_narrative_messages(inputs)
      narrative_parts: list[str] = []
      for chunk in self.llm_client.stream_narrative(messages):
        narrative_parts.append(chunk)
        yield _sse_data({"type": "chunk", "text": chunk})
      narrative = "".join(narrative_parts).strip()
      if not narrative:
        yield _sse_data({"type": "error", "detail": "LLM 未返回有效评估正文"})
        return
      metrics = run_metrics_phase(
        inputs=inputs,
        narrative_text=narrative,
        llm_client=self.llm_client,
      )
      estimate = EstimateResult(
        estimated_cefr=metrics.estimated_cefr,
        confidence=metrics.confidence,
        reasoning_summary=narrative,
        recommended_start_level=metrics.recommended_start_level,
      )
      self._save_latest_result(db=db, user_id=user_id, profile=profile, estimate=estimate)
      yield _sse_data(
        {
          "type": "complete",
          "estimate": estimate.model_dump(),
          "profile": profile.model_dump(),
          "message": "已完成英语水平预估。",
        },
      )
    except ValueError as exc:
      yield _sse_data({"type": "error", "detail": str(exc)})
    except SQLAlchemyError as exc:
      yield _sse_data({"type": "error", "detail": _migration_hint_message(exc)})
    except Exception as exc:
      yield _sse_data({"type": "error", "detail": f"评估过程出错: {exc}"})

  def get_latest(self, *, user_id: int, db: Session) -> AssessmentLatestResponse | None:
    statement = select(AssessmentResult).where(AssessmentResult.user_id == user_id)
    record = db.scalar(statement)
    if record is None:
      return None
    return AssessmentLatestResponse(
      profile=UserProfilePayload.model_validate(record.profile_json),
      estimate=EstimateResult.model_validate(record.estimate_json),
      message="已加载历史评估结果。",
    )

  @staticmethod
  def _save_latest_result(
    *,
    db: Session,
    user_id: int,
    profile: UserProfilePayload,
    estimate: EstimateResult,
  ) -> None:
    statement = select(AssessmentResult).where(AssessmentResult.user_id == user_id)
    record = db.scalar(statement)
    if record is None:
      record = AssessmentResult(
        user_id=user_id,
        profile_json=profile.model_dump(),
        estimate_json=estimate.model_dump(),
      )
      db.add(record)
    else:
      record.profile_json = profile.model_dump()
      record.estimate_json = estimate.model_dump()
    db.commit()
