import io
from functools import lru_cache

from minio import Minio
from minio.error import S3Error

from app.core.config import settings
from app.core.logging import get_logger


logger = get_logger(__name__)


@lru_cache
def get_minio_client() -> Minio:
  client = Minio(
    settings.minio_endpoint,
    access_key=settings.minio_access_key,
    secret_key=settings.minio_secret_key,
    secure=settings.minio_secure,
  )
  return client


def ensure_bucket_exists() -> None:
  client = get_minio_client()
  bucket_name = settings.minio_bucket_raw_docs
  found = client.bucket_exists(bucket_name)
  if not found:
    logger.info("Creating MinIO bucket: %s", bucket_name)
    client.make_bucket(bucket_name)


def upload_raw_document(object_key: str, file_bytes: bytes, content_type: str) -> None:
  ensure_bucket_exists()
  client = get_minio_client()
  client.put_object(
    bucket_name=settings.minio_bucket_raw_docs,
    object_name=object_key,
    data=io.BytesIO(file_bytes),
    length=len(file_bytes),
    content_type=content_type,
  )
  logger.info("Uploaded raw document to MinIO: key=%s size=%s", object_key, len(file_bytes))


def safe_upload_raw_document(object_key: str, file_bytes: bytes, content_type: str) -> None:
  try:
    upload_raw_document(object_key, file_bytes, content_type)
  except S3Error as exc:
    logger.exception("MinIO upload failed: key=%s", object_key)
    raise RuntimeError("文档原件上传失败") from exc


def get_raw_document_bytes(object_key: str) -> bytes:
  ensure_bucket_exists()
  client = get_minio_client()
  response = client.get_object(settings.minio_bucket_raw_docs, object_key)
  try:
    content = response.read()
    logger.info("Downloaded raw document from MinIO: key=%s size=%s", object_key, len(content))
    return content
  finally:
    response.close()
    response.release_conn()


def safe_get_raw_document_bytes(object_key: str) -> bytes:
  try:
    return get_raw_document_bytes(object_key)
  except S3Error as exc:
    logger.exception("MinIO download failed: key=%s", object_key)
    raise RuntimeError("读取文档原件失败") from exc

