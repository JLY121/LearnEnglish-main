from app.core.celery_app import celery_app
from app.services.document_pipeline import process_document_task
from app.services.document_rewrite_runner import run_document_rewrite_job_impl


@celery_app.task(name="app.tasks.process_document_task")
def process_document_task_job(
  *,
  task_id: int,
  user_id: int,
  title: str,
  source_type: str,
  file_name: str | None = None,
  minio_object_key: str | None = None,
  text_content: str | None = None,
) -> None:
  process_document_task(
    task_id=task_id,
    user_id=user_id,
    title=title,
    source_type=source_type,
    file_name=file_name,
    minio_object_key=minio_object_key,
    text_content=text_content,
  )


@celery_app.task(name="app.tasks.process_document_rewrite_job")
def process_document_rewrite_job(*, job_id: int) -> None:
  run_document_rewrite_job_impl(job_id=job_id)

