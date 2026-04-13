from functools import lru_cache
from datetime import timedelta
from pathlib import Path
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from dotenv import load_dotenv


_BACKEND_ROOT = Path(__file__).resolve().parents[2]
# 先加载 .env，再补充加载 .env.example（不覆盖已存在环境变量）
load_dotenv(_BACKEND_ROOT / ".env", override=False)
load_dotenv(_BACKEND_ROOT / ".env.example", override=False)


class Settings(BaseSettings):
  app_name: str = "Learn English Backend"
  app_env: str = "development"
  api_v1_prefix: str = "/api/v1"
  secret_key: str = "change-me-in-production"
  algorithm: str = "HS256"
  access_token_expire_minutes: int = 60 * 24

  mysql_user: str = "learn_user"
  mysql_password: str = "learn_password"
  mysql_host: str = "mysql"
  mysql_port: int = 3306
  mysql_db: str = "learn_english"

  minio_endpoint: str = "minio:9000"
  minio_access_key: str = "minioadmin"
  minio_secret_key: str = "minioadmin"
  minio_bucket_raw_docs: str = "learning-raw-docs"
  minio_secure: bool = False

  mongo_host: str = "mongo"
  mongo_port: int = 27017
  mongo_db: str = "learn_english_docs"
  mongo_username: str = ""
  mongo_password: str = ""
  redis_host: str = "redis"
  redis_port: int = 6379
  redis_db: int = 0
  redis_password: str = ""
  celery_broker_url_value: str = Field(default="", alias="CELERY_BROKER_URL")
  celery_result_backend_value: str = Field(default="", alias="CELERY_RESULT_BACKEND")
  document_task_timeout_minutes: int = 20

  cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
  cors_allow_origin_regex: str = r"https?://(localhost|127\.0\.0\.1|backend)(:\d+)?$"
  llm_provider: Literal["glm", "kimi"] = "glm"

  glm_api_key: str = ""
  glm_api_base: str = "https://open.bigmodel.cn/api/paas/v4"
  glm_model: str = "glm-4.6v"
  glm_model_fast: str = "glm-4-flash"
  glm_model_multi_mode: str = "glm-4.6v"
  glm_request_timeout_seconds: int = 90
  # 部分 GLM 模型（如 glm-4.6v）仅允许 temperature=1，否则会 400
  glm_temperature: float = 1.0

  kimi_api_key: str = ""
  kimi_api_base: str = "https://api.moonshot.cn/v1"
  kimi_model: str = "kimi-k2.5"
  kimi_model_fast: str = "kimi-k2-turbo-preview"
  # 与 GLM 对称：多模态/高质量备用模型名（variant=multi 时使用；可与 KIMI_MODEL 相同）
  kimi_model_multi_mode: str = "kimi-k2.5"
  kimi_request_timeout_seconds: int = 90
  kimi_temperature: float = 1.0
  # 长文本任务（文档全文改写等）HTTP 读超时，应大于上述普通超时
  llm_long_request_timeout_seconds: int = 300

  # Merriam-Webster Collegiate Dictionary API（点击查词；环境变量 DICT_API_KEY）
  dict_api_key: str = ""

  model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

  @property
  def database_url(self) -> str:
    return (
      "mysql+pymysql://"
      f"{self.mysql_user}:{self.mysql_password}"
      f"@{self.mysql_host}:{self.mysql_port}/{self.mysql_db}"
    )

  @property
  def cors_origin_list(self) -> list[str]:
    return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

  @property
  def mongo_url(self) -> str:
    if self.mongo_username and self.mongo_password:
      return (
        "mongodb://"
        f"{self.mongo_username}:{self.mongo_password}"
        f"@{self.mongo_host}:{self.mongo_port}/{self.mongo_db}"
      )
    return f"mongodb://{self.mongo_host}:{self.mongo_port}/{self.mongo_db}"

  @property
  def redis_url(self) -> str:
    if self.redis_password:
      return (
        "redis://:"
        f"{self.redis_password}"
        f"@{self.redis_host}:{self.redis_port}/{self.redis_db}"
      )
    return f"redis://{self.redis_host}:{self.redis_port}/{self.redis_db}"

  @property
  def celery_broker_url(self) -> str:
    if self.celery_broker_url_value:
      return self.celery_broker_url_value
    return self.redis_url

  @property
  def celery_result_backend(self) -> str:
    if self.celery_result_backend_value:
      return self.celery_result_backend_value
    return self.redis_url

  @property
  def document_task_timeout_seconds(self) -> int:
    return int(timedelta(minutes=self.document_task_timeout_minutes).total_seconds())


@lru_cache
def get_settings() -> Settings:
  return Settings()


settings = get_settings()

