from celery import Celery

from app.core.config import settings
from app.core.logging import get_logger


logger = get_logger(__name__)
celery_app = Celery("learn_english")
celery_app.conf.update(
  broker_url=settings.celery_broker_url,
  result_backend=settings.celery_result_backend,
  task_serializer="json",
  accept_content=["json"],
  result_serializer="json",
  timezone="Asia/Shanghai",
  enable_utc=False,
)
celery_app.autodiscover_tasks(["app.tasks"], related_name="document_tasks")
logger.info("Celery configured with broker=%s backend=%s", settings.celery_broker_url, settings.celery_result_backend)

