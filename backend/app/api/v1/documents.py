from pathlib import Path
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.logging import get_logger
from app.core.config import settings
from app.db.session import get_db
from app.models.assessment_result import AssessmentResult
from app.models.document_rewrite_job import DocumentRewriteJob
from app.models.document_task import DocumentTask
from app.models.learning_session import LearningSession
from app.models.user import User
from app.schemas.document import (
  DocumentResultPageResponse,
  DocumentTaskCreateResponse,
  DocumentTaskStatusResponse,
  TextLookupResponse,
  TASK_STATUS_FAILED,
  TASK_STATUS_PROCESSING,
  TASK_STATUS_SUCCESS,
)
from app.schemas.document_rewrite import (
  DocumentRestoreOriginalResponse,
  DocumentRewriteJobStatusResponse,
  DocumentRewriteStartResponse,
  DocumentViewSwitchResponse,
  REWRITE_STATUS_FAILED,
  REWRITE_STATUS_PROCESSING,
)
from app.services.text_lookup import get_word_lemma, translate_text_to_zh
from app.services.storage_minio import safe_upload_raw_document
from app.services.document_parser import build_preview_from_paragraphs
from app.services.storage_mongo import (
  get_document_result_doc,
  get_document_result_page,
  get_rewrite_view_flags,
  has_restorable_baseline,
  restore_baseline_to_current,
  switch_to_rewritten_view,
)
from app.tasks.document_tasks import process_document_rewrite_job, process_document_task_job


router = APIRouter(prefix="/documents", tags=["documents"])
logger = get_logger(__name__)
ALLOWED_SUFFIXES = [".txt", ".pdf", ".docx", ".doc"]


def _mark_task_timeout_if_needed(task: DocumentTask, db: Session) -> DocumentTask:
  if task.status != TASK_STATUS_PROCESSING or task.created_at is None:
    return task
  now = datetime.now(timezone.utc)
  created_at = task.created_at
  if created_at.tzinfo is None:
    created_at = created_at.replace(tzinfo=timezone.utc)
  age_seconds = (now - created_at).total_seconds()
  if age_seconds <= settings.document_task_timeout_seconds:
    return task

  task.status = TASK_STATUS_FAILED
  task.error_message = "处理超时，请重试"
  session = db.get(LearningSession, task.session_id) if task.session_id else None
  if session:
    session.status = TASK_STATUS_FAILED
  db.commit()
  db.refresh(task)
  logger.warning("Document task marked as timeout failed: task_id=%s age_seconds=%s", task.id, int(age_seconds))
  return task


@router.post("/tasks", response_model=DocumentTaskCreateResponse, status_code=status.HTTP_201_CREATED)
async def create_document_task(
  title: str = Form(...),
  source_type: str = Form(...),
  session_id: int | None = Form(None),
  text_content: str | None = Form(None),
  file: UploadFile | None = File(None),
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  logger.info("Document task create requested: user_id=%s source=%s title=%s", current_user.id, source_type, title)
  normalized_source = source_type.strip().lower()
  if normalized_source not in ["upload", "text"]:
    raise HTTPException(status_code=400, detail="source_type 仅支持 upload 或 text")

  if normalized_source == "upload":
    if file is None:
      raise HTTPException(status_code=400, detail="请上传文件")
    if not any(file.filename.lower().endswith(suffix) for suffix in ALLOWED_SUFFIXES):
      raise HTTPException(status_code=400, detail="仅支持 TXT/PDF/DOCX 文件")
    file_bytes = await file.read()
    if not file_bytes:
      raise HTTPException(status_code=400, detail="上传文件为空")
    file_name = file.filename
    content_type = file.content_type or "application/octet-stream"
    file_suffix = Path(file_name).suffix.lower()
  else:
    if not text_content or not text_content.strip():
      raise HTTPException(status_code=400, detail="请输入学习内容文本")
    file_bytes = None
    file_name = None
    content_type = "text/plain"
    file_suffix = ""

  title_value = title.strip()
  if not title_value:
    raise HTTPException(status_code=400, detail="学习内容名称不能为空")

  session: LearningSession | None = None
  if session_id is not None:
    session_statement = select(LearningSession).where(
      LearningSession.id == session_id,
      LearningSession.user_id == current_user.id,
      LearningSession.deleted_at.is_(None),
    )
    session = db.scalar(session_statement)
    if session is None:
      raise HTTPException(status_code=404, detail="学习会话不存在")
    session.title = title_value
  else:
    session = LearningSession(
      user_id=current_user.id,
      title=title_value,
      preview=f"学习主题：{title_value}",
      status=TASK_STATUS_PROCESSING,
    )
    db.add(session)
    db.flush()

  task = DocumentTask(
    user_id=current_user.id,
    session_id=session.id,
    title=title_value,
    source_type=normalized_source,
    file_name=file_name,
    minio_object_key=None,
    status=TASK_STATUS_PROCESSING,
  )
  db.add(task)
  db.flush()

  session.current_task_id = task.id
  session.status = TASK_STATUS_PROCESSING
  session.preview = (text_content or "").strip()[:120] if normalized_source == "text" else f"文件：{file_name}"
  db.commit()
  db.refresh(task)
  db.refresh(session)

  try:
    if normalized_source == "upload":
      object_key = f"user-{current_user.id}/task-{task.id}/{uuid4().hex}{file_suffix}"
      safe_upload_raw_document(object_key, file_bytes or b"", content_type)
      task.minio_object_key = object_key
      db.commit()

    process_document_task_job.delay(
      task_id=task.id,
      user_id=current_user.id,
      title=task.title,
      source_type=normalized_source,
      file_name=file_name,
      minio_object_key=task.minio_object_key,
      text_content=text_content,
    )
  except Exception as exc:  # noqa: BLE001
    logger.exception("Document task enqueue failed: task_id=%s user_id=%s", task.id, current_user.id)
    task.status = TASK_STATUS_FAILED
    task.error_message = f"任务投递失败: {exc}"
    session.status = TASK_STATUS_FAILED
    db.commit()
    raise HTTPException(status_code=500, detail="任务提交失败，请稍后重试") from exc

  logger.info("Document task created: task_id=%s user_id=%s", task.id, current_user.id)
  return DocumentTaskCreateResponse(task_id=task.id, status=task.status, learning_item_id=session.id)


@router.get("/tasks/{task_id}", response_model=DocumentTaskStatusResponse)
def get_document_task_status(
  task_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  task = db.get(DocumentTask, task_id)
  if task is None or task.user_id != current_user.id:
    raise HTTPException(status_code=404, detail="任务不存在")
  task = _mark_task_timeout_if_needed(task, db)
  logger.info("Document task status requested: task_id=%s user_id=%s status=%s", task.id, current_user.id, task.status)
  return DocumentTaskStatusResponse(
    task_id=task.id,
    title=task.title,
    status=task.status,
    error_message=task.error_message,
  )


@router.get("/tasks/{task_id}/result", response_model=DocumentResultPageResponse)
def get_document_result(
  task_id: int,
  page: int = Query(default=1, ge=1),
  page_size: int = Query(default=200, ge=20, le=500),
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  task = db.get(DocumentTask, task_id)
  if task is None or task.user_id != current_user.id:
    raise HTTPException(status_code=404, detail="任务不存在")
  task = _mark_task_timeout_if_needed(task, db)
  if task.status == TASK_STATUS_PROCESSING:
    raise HTTPException(status_code=409, detail="文档仍在上传/解析中")
  if task.status == TASK_STATUS_FAILED:
    raise HTTPException(status_code=409, detail=task.error_message or TASK_STATUS_FAILED)
  if task.status != TASK_STATUS_SUCCESS:
    raise HTTPException(status_code=409, detail="任务状态异常")

  paragraphs, total_paragraphs, total_tokens = get_document_result_page(
    task_id=task_id,
    user_id=current_user.id,
    page=page,
    page_size=page_size,
  )
  has_more = page * page_size < total_paragraphs
  viewing_rewritten, has_snapshot = get_rewrite_view_flags(task_id=task_id, user_id=current_user.id)
  restorable = has_restorable_baseline(task_id=task_id, user_id=current_user.id)
  return DocumentResultPageResponse(
    task_id=task.id,
    page=page,
    page_size=page_size,
    total_tokens=total_tokens,
    total_paragraphs=total_paragraphs,
    has_more=has_more,
    has_restorable_baseline=restorable,
    viewing_rewritten=viewing_rewritten,
    has_rewritten_snapshot=has_snapshot,
    paragraphs=paragraphs,
    tokens=[],
  )


@router.post(
  "/tasks/{task_id}/rewrite",
  response_model=DocumentRewriteStartResponse,
  status_code=status.HTTP_202_ACCEPTED,
)
def start_document_rewrite(
  task_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  task = db.get(DocumentTask, task_id)
  if task is None or task.user_id != current_user.id:
    raise HTTPException(status_code=404, detail="任务不存在")
  task = _mark_task_timeout_if_needed(task, db)
  if task.status != TASK_STATUS_SUCCESS:
    raise HTTPException(status_code=409, detail="文档未就绪，无法改写")

  assessment = db.scalar(select(AssessmentResult).where(AssessmentResult.user_id == current_user.id))
  if assessment is None:
    raise HTTPException(
      status_code=403,
      detail={
        "code": "ASSESSMENT_REQUIRED",
        "message": "要使用文档改写功能，需要先完成英语能力评估",
      },
    )

  existing = db.scalars(
    select(DocumentRewriteJob)
    .where(
      DocumentRewriteJob.task_id == task_id,
      DocumentRewriteJob.status == REWRITE_STATUS_PROCESSING,
    )
    .limit(1),
  ).first()
  if existing is not None:
    raise HTTPException(
      status_code=409,
      detail={"code": "REWRITE_IN_PROGRESS", "job_id": existing.id, "message": "该文档正在改写中"},
    )

  viewing, _ = get_rewrite_view_flags(task_id=task_id, user_id=current_user.id)
  if viewing:
    raise HTTPException(
      status_code=409,
      detail={
        "code": "ALREADY_VIEWING_REWRITTEN",
        "message": "当前正在查看改写后正文，请先恢复原文后再发起改写",
      },
    )

  job = DocumentRewriteJob(
    task_id=task_id,
    user_id=current_user.id,
    status=REWRITE_STATUS_PROCESSING,
    stage=None,
  )
  db.add(job)
  db.commit()
  db.refresh(job)

  try:
    process_document_rewrite_job.delay(job_id=job.id)
  except Exception as exc:  # noqa: BLE001
    logger.exception("Rewrite job enqueue failed: job_id=%s", job.id)
    job.status = REWRITE_STATUS_FAILED
    job.error_message = f"任务投递失败: {exc}"
    db.commit()
    raise HTTPException(status_code=500, detail="改写任务提交失败，请稍后重试") from exc

  logger.info("Document rewrite job created: job_id=%s task_id=%s", job.id, task_id)
  return DocumentRewriteStartResponse(job_id=job.id, status=job.status)


@router.get("/tasks/{task_id}/rewrite/{job_id}", response_model=DocumentRewriteJobStatusResponse)
def get_document_rewrite_job_status(
  task_id: int,
  job_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  task = db.get(DocumentTask, task_id)
  if task is None or task.user_id != current_user.id:
    raise HTTPException(status_code=404, detail="任务不存在")
  job = db.get(DocumentRewriteJob, job_id)
  if job is None or job.user_id != current_user.id or job.task_id != task_id:
    raise HTTPException(status_code=404, detail="改写任务不存在")
  return DocumentRewriteJobStatusResponse(
    job_id=job.id,
    status=job.status,
    stage=job.stage,
    error_message=job.error_message,
    document_cefr=job.document_cefr,
    user_cefr=job.user_cefr,
    direction=job.direction,
  )


@router.post("/tasks/{task_id}/restore-original", response_model=DocumentRestoreOriginalResponse)
def restore_document_original(
  task_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  task = db.get(DocumentTask, task_id)
  if task is None or task.user_id != current_user.id:
    raise HTTPException(status_code=404, detail="任务不存在")
  task = _mark_task_timeout_if_needed(task, db)
  if task.status != TASK_STATUS_SUCCESS:
    raise HTTPException(status_code=409, detail="文档未就绪")

  ok = restore_baseline_to_current(task_id=task_id, user_id=current_user.id)
  if ok and task.session_id:
    session = db.get(LearningSession, task.session_id)
    if session:
      doc = get_document_result_doc(task_id=task_id, user_id=current_user.id)
      if doc and doc.get("paragraphs"):
        session.preview = build_preview_from_paragraphs(doc["paragraphs"]) or session.preview
      db.commit()

  return DocumentRestoreOriginalResponse(restored=ok)


@router.post("/tasks/{task_id}/switch-to-rewritten", response_model=DocumentViewSwitchResponse)
def switch_to_rewritten_document(
  task_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  task = db.get(DocumentTask, task_id)
  if task is None or task.user_id != current_user.id:
    raise HTTPException(status_code=404, detail="任务不存在")
  task = _mark_task_timeout_if_needed(task, db)
  if task.status != TASK_STATUS_SUCCESS:
    raise HTTPException(status_code=409, detail="文档未就绪")

  ok = switch_to_rewritten_view(task_id=task_id, user_id=current_user.id)
  if ok and task.session_id:
    session = db.get(LearningSession, task.session_id)
    if session:
      doc = get_document_result_doc(task_id=task_id, user_id=current_user.id)
      if doc and doc.get("paragraphs"):
        session.preview = build_preview_from_paragraphs(doc["paragraphs"]) or session.preview
      db.commit()

  return DocumentViewSwitchResponse(switched=ok)


# 实现单词和整句的词型转换和翻译
@router.get("/lookup", response_model=TextLookupResponse)
def get_text_lookup(
  text: str = Query(..., min_length=1, max_length=500),
  mode: str = Query(default="word", pattern="^(word|sentence)$"),
  current_user: User = Depends(get_current_user),
):
  _ = current_user
  source_text = " ".join(text.split()).strip()
  if not source_text:
    raise HTTPException(status_code=400, detail="查询文本不能为空")
  lemma = get_word_lemma(source_text) if mode == "word" else None
  translation = translate_text_to_zh(source_text if mode == "sentence" else (lemma or source_text))
  return TextLookupResponse(
    source_text=source_text,
    mode=mode,
    lemma=lemma,
    translation=translation,
  )

