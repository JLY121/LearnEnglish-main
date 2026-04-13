from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.logging import get_logger
from app.db.session import get_db
from app.models.document_task import DocumentTask
from app.models.learning_session import LearningSession
from app.models.user import User
from app.schemas.learning import (
  LearningContentResponse,
  LearningItemCreateRequest,
  LearningItemRenameRequest,
  LearningItemResponse,
)
from app.schemas.document import TASK_STATUS_FAILED, TASK_STATUS_PROCESSING, TASK_STATUS_SUCCESS
from app.services.storage_mongo import get_document_result_page


router = APIRouter(prefix="/learning-items", tags=["learning"])
logger = get_logger(__name__)


def _progress_by_status(status_value: str) -> int:
  if status_value == TASK_STATUS_SUCCESS:
    return 100
  if status_value == TASK_STATUS_PROCESSING:
    return 35
  if status_value == TASK_STATUS_FAILED:
    return 0
  return 0


def _require_session(db: Session, item_id: int, user_id: int) -> LearningSession:
  statement = select(LearningSession).where(
    LearningSession.id == item_id,
    LearningSession.user_id == user_id,
    LearningSession.deleted_at.is_(None),
  )
  session = db.scalar(statement)
  if session is None:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="学习内容不存在")
  return session


@router.get("", response_model=list[LearningItemResponse])
def get_learning_items(
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  statement = (
    select(LearningSession)
    .where(
      LearningSession.user_id == current_user.id,
      LearningSession.deleted_at.is_(None),
    )
    .order_by(desc(LearningSession.updated_at))
  )
  sessions = db.scalars(statement).all()
  logger.info("Learning sessions requested: user_id=%s count=%s", current_user.id, len(sessions))
  return [
    LearningItemResponse(
      id=session.id,
      title=session.title,
      preview=session.preview,
      progress=_progress_by_status(session.status),
      current_task_id=session.current_task_id,
    )
    for session in sessions
  ]


@router.post("", response_model=LearningItemResponse, status_code=status.HTTP_201_CREATED)
def create_learning_item(
  payload: LearningItemCreateRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  title = payload.title.strip()
  if not title:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="学习内容名称不能为空")

  session = LearningSession(
    user_id=current_user.id,
    title=title,
    preview=f"学习主题：{title}",
    status="未开始",
  )
  db.add(session)
  db.commit()
  db.refresh(session)
  logger.info("Learning session created: user_id=%s session_id=%s", current_user.id, session.id)
  return LearningItemResponse(
    id=session.id,
    title=session.title,
    preview=session.preview,
    progress=0,
    current_task_id=session.current_task_id,
  )


@router.patch("/{item_id}", response_model=LearningItemResponse)
def rename_learning_item(
  item_id: int,
  payload: LearningItemRenameRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  session = _require_session(db, item_id, current_user.id)
  title = payload.title.strip()
  if not title:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="学习内容名称不能为空")

  session.title = title
  if not (session.preview or "").strip():
    session.preview = f"学习主题：{title}"
  db.commit()
  db.refresh(session)
  logger.info("Learning session renamed: user_id=%s session_id=%s", current_user.id, session.id)
  return LearningItemResponse(
    id=session.id,
    title=session.title,
    preview=session.preview,
    progress=_progress_by_status(session.status),
    current_task_id=session.current_task_id,
  )


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_learning_item(
  item_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  session = _require_session(db, item_id, current_user.id)
  session.deleted_at = datetime.now(timezone.utc)
  db.commit()
  logger.info("Learning session deleted: user_id=%s session_id=%s", current_user.id, session.id)
  return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{item_id}", response_model=LearningContentResponse)
def get_learning_item_detail(
  item_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  session = _require_session(db, item_id, current_user.id)

  content = session.preview or "文档解析完成后，可在此查看学习内容。"
  if session.current_task_id:
    task = db.get(DocumentTask, session.current_task_id)
    if task and task.user_id == current_user.id and task.status == TASK_STATUS_SUCCESS:
      paragraphs, _, _ = get_document_result_page(
        task_id=task.id,
        user_id=current_user.id,
        page=1,
        page_size=3,
      )
      if paragraphs:
        content_parts: list[str] = []
        for paragraph in paragraphs:
          runs = paragraph.get("runs", [])
          if not isinstance(runs, list):
            continue
          paragraph_text = "".join(f"{run.get('word', '')}{run.get('trailing', '')}" for run in runs).strip()
          if paragraph_text:
            content_parts.append(paragraph_text)
        if content_parts:
          content = "\n\n".join(content_parts)

  logger.info("Learning session detail requested: user_id=%s session_id=%s", current_user.id, session.id)
  return LearningContentResponse(
    id=session.id,
    title=session.title,
    progress=_progress_by_status(session.status),
    content=content,
  )

