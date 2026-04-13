from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.assessment import (
  AssessmentEstimateRequest,
  AssessmentEstimateResponse,
  AssessmentLatestResponse,
)
from app.services.assessment_service import AssessmentService


router = APIRouter(prefix="/assessment", tags=["assessment"])
assessment_service = AssessmentService()


def _raise_service_http_error(exc: ValueError) -> None:
  detail = str(exc)
  if "不存在" in detail:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail) from exc
  if "超时" in detail:
    raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=detail) from exc
  if "网络连接失败" in detail or "接口调用失败" in detail:
    raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=detail) from exc
  raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail) from exc


@router.post("/estimate", response_model=AssessmentEstimateResponse, status_code=status.HTTP_200_OK)
def estimate_assessment_level(
  payload: AssessmentEstimateRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  try:
    return assessment_service.estimate(profile=payload.profile, user_id=current_user.id, db=db)
  except ValueError as exc:
    _raise_service_http_error(exc)


@router.post("/estimate/stream", status_code=status.HTTP_200_OK)
def estimate_assessment_level_stream(
  payload: AssessmentEstimateRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  def event_gen():
    yield from assessment_service.estimate_stream(profile=payload.profile, user_id=current_user.id, db=db)

  return StreamingResponse(
    event_gen(),
    media_type="text/event-stream",
    headers={
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  )


@router.get("/latest", response_model=AssessmentLatestResponse, status_code=status.HTTP_200_OK)
def get_latest_assessment_estimate(
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  result = assessment_service.get_latest(user_id=current_user.id, db=db)
  if result is None:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="暂无历史评估结果")
  return result
