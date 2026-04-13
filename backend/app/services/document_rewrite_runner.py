from sqlalchemy import select

from app.agents.document_rewrite_graph import run_document_rewrite_pipeline
from app.core.logging import get_logger
from app.db.session import SessionLocal
from app.models.assessment_result import AssessmentResult
from app.models.document_rewrite_job import DocumentRewriteJob
from app.models.document_task import DocumentTask
from app.models.learning_session import LearningSession
from app.schemas.document import TASK_STATUS_SUCCESS
from app.schemas.document_rewrite import (
  REWRITE_STAGE_COMPLETED,
  REWRITE_STATUS_FAILED,
  REWRITE_STATUS_PROCESSING,
  REWRITE_STATUS_SUCCESS,
)
from app.services.document_parser import (
  build_document_paragraphs,
  build_preview_from_paragraphs,
  paragraphs_to_plain_text,
)
from app.services.llm_client import LLMClient
from app.services.storage_mongo import (
  ensure_baseline_snapshot,
  get_document_result_doc,
  update_document_paragraphs_after_rewrite,
)

logger = get_logger(__name__)


def _user_cefr_from_assessment(estimate_json: dict | None) -> str | None:
  if not estimate_json:
    return None
  return estimate_json.get("recommended_start_level") or estimate_json.get("estimated_cefr")


def run_document_rewrite_job_impl(*, job_id: int) -> None:
  db = SessionLocal()
  llm_client = LLMClient()
  try:
    job = db.get(DocumentRewriteJob, job_id)
    if job is None:
      logger.warning("Rewrite job not found: job_id=%s", job_id)
      return

    task = db.get(DocumentTask, job.task_id)
    if task is None or task.user_id != job.user_id:
      job.status = REWRITE_STATUS_FAILED
      job.error_message = "学习任务不存在"
      job.stage = None
      db.commit()
      return

    if task.status != TASK_STATUS_SUCCESS:
      job.status = REWRITE_STATUS_FAILED
      job.error_message = "文档未就绪，无法改写"
      job.stage = None
      db.commit()
      return

    assessment = db.scalar(select(AssessmentResult).where(AssessmentResult.user_id == job.user_id))
    user_cefr = _user_cefr_from_assessment(assessment.estimate_json if assessment else None)
    if not user_cefr:
      job.status = REWRITE_STATUS_FAILED
      job.error_message = "缺少英语水平评估"
      job.stage = None
      db.commit()
      return

    job.status = REWRITE_STATUS_PROCESSING
    job.user_cefr = user_cefr
    job.stage = "evaluating"
    db.commit()

    user_id = job.user_id
    task_id = task.id

    mongo_doc = get_document_result_doc(task_id=task_id, user_id=user_id)
    if not mongo_doc or not mongo_doc.get("paragraphs"):
      job.status = REWRITE_STATUS_FAILED
      job.error_message = "未找到文档内容"
      job.stage = None
      db.commit()
      return

    ensure_baseline_snapshot(task_id=task_id, user_id=user_id)

    paragraphs_raw = mongo_doc.get("paragraphs") or []
    source_text = paragraphs_to_plain_text(paragraphs_raw)
    if not source_text.strip():
      job.status = REWRITE_STATUS_FAILED
      job.error_message = "文档正文为空"
      job.stage = None
      db.commit()
      return

    def on_stage(stage: str) -> None:
      j = db.get(DocumentRewriteJob, job_id)
      if j:
        j.stage = stage
        db.commit()

    try:
      result = run_document_rewrite_pipeline(
        source_text=source_text,
        user_cefr=user_cefr,
        llm_client=llm_client,
        on_stage=on_stage,
      )
    except Exception as exc:  # noqa: BLE001
      logger.exception("Rewrite pipeline failed: job_id=%s", job_id)
      job = db.get(DocumentRewriteJob, job_id)
      if job:
        job.status = REWRITE_STATUS_FAILED
        job.error_message = str(exc)
        job.stage = None
        db.commit()
      return

    final_text = (result.get("final_text") or "").strip()
    if not final_text:
      job = db.get(DocumentRewriteJob, job_id)
      if job:
        job.status = REWRITE_STATUS_FAILED
        job.error_message = "改写结果为空"
        job.stage = None
        db.commit()
      return

    new_paragraphs, total_tokens = build_document_paragraphs(final_text)
    update_document_paragraphs_after_rewrite(
      task_id=task_id,
      user_id=user_id,
      paragraphs=new_paragraphs,
      total_tokens=total_tokens,
      last_rewrite_job_id=job_id,
    )

    job = db.get(DocumentRewriteJob, job_id)
    if job:
      job.status = REWRITE_STATUS_SUCCESS
      job.stage = REWRITE_STAGE_COMPLETED
      job.document_cefr = str(result.get("document_cefr", ""))
      job.direction = str(result.get("direction", ""))
      job.error_message = None
      db.commit()

    session = db.get(LearningSession, task.session_id) if task.session_id else None
    if session:
      session.preview = build_preview_from_paragraphs(new_paragraphs) or session.preview
      db.commit()

    logger.info("Rewrite job finished: job_id=%s task_id=%s", job_id, task_id)
  finally:
    db.close()
