from app.core.logging import get_logger
from app.db.session import SessionLocal
from app.models.document_task import DocumentTask
from app.models.learning_session import LearningSession
from app.schemas.document import TASK_STATUS_FAILED, TASK_STATUS_PROCESSING, TASK_STATUS_SUCCESS
from app.services.document_parser import build_document_paragraphs, build_preview_from_paragraphs, extract_text_from_bytes
from app.services.storage_minio import safe_get_raw_document_bytes
from app.services.storage_mongo import save_document_result


logger = get_logger(__name__)


def process_document_task(
  *,
  task_id: int,
  user_id: int,
  title: str,
  source_type: str,
  file_name: str | None = None,
  minio_object_key: str | None = None,
  text_content: str | None = None,
) -> None:
  db = SessionLocal()
  logger.info("Document task started: task_id=%s user_id=%s source=%s", task_id, user_id, source_type)
  try:
    task = db.get(DocumentTask, task_id)
    if not task or task.user_id != user_id:
      logger.warning("Task not found for background processing: task_id=%s user_id=%s", task_id, user_id)
      return

    session = db.get(LearningSession, task.session_id) if task.session_id else None
    task.status = TASK_STATUS_PROCESSING
    task.error_message = None
    if session:
      session.status = TASK_STATUS_PROCESSING
      session.current_task_id = task.id
    db.commit()

    if source_type == "upload":
      if not file_name:
        raise ValueError("上传文件不能为空")

      object_key = minio_object_key or task.minio_object_key
      if not object_key:
        raise ValueError("缺少文档存储信息")

      file_bytes = safe_get_raw_document_bytes(object_key)
      raw_text = extract_text_from_bytes(file_name, file_bytes)
    else:
      raw_text = (text_content or "").strip()
      if not raw_text:
        raise ValueError("输入内容不能为空")

    paragraphs, total_tokens = build_document_paragraphs(raw_text)
    save_document_result(
      task_id=task_id,
      user_id=user_id,
      title=title,
      paragraphs=paragraphs,
      total_tokens=total_tokens,
    )

    task.status = TASK_STATUS_SUCCESS
    task.error_message = None
    if session:
      session.status = TASK_STATUS_SUCCESS
      session.preview = build_preview_from_paragraphs(paragraphs) or session.preview
    db.commit()
    logger.info("Document task finished successfully: task_id=%s user_id=%s", task_id, user_id)
  except Exception as exc:  # noqa: BLE001
    logger.exception("Document task failed: task_id=%s user_id=%s", task_id, user_id)
    task = db.get(DocumentTask, task_id)
    if task:
      task.status = TASK_STATUS_FAILED
      task.error_message = str(exc)
      if task.session_id:
        session = db.get(LearningSession, task.session_id)
        if session:
          session.status = TASK_STATUS_FAILED
      db.commit()
  finally:
    db.close()

