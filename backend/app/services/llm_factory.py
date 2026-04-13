from typing import Literal

from langchain_openai import ChatOpenAI

from app.core.config import settings

LLMVariant = Literal["default", "fast", "multi"]
LLMProvider = Literal["glm", "kimi"]


def _resolve_glm_model(variant: LLMVariant) -> str:
  if variant == "fast":
    return settings.glm_model_fast
  if variant == "multi":
    return settings.glm_model_multi_mode
  return settings.glm_model


def _resolve_kimi_model(variant: LLMVariant) -> str:
  if variant == "fast":
    return settings.kimi_model_fast
  if variant == "multi":
    return settings.kimi_model_multi_mode
  return settings.kimi_model


def create_llm_by_provider(
  *,
  provider: LLMProvider | None = None,
  variant: LLMVariant = "default",
  long_running: bool = False,
) -> ChatOpenAI:
  resolved_provider = provider or settings.llm_provider
  glm_timeout = (
    settings.llm_long_request_timeout_seconds if long_running else settings.glm_request_timeout_seconds
  )
  kimi_timeout = (
    settings.llm_long_request_timeout_seconds if long_running else settings.kimi_request_timeout_seconds
  )
  if resolved_provider == "glm":
    if not settings.glm_api_key:
      raise ValueError("GLM_API_KEY 未配置，无法调用 GLM 模型")
    model_name = _resolve_glm_model(variant)
    return ChatOpenAI(
      model=model_name,
      api_key=settings.glm_api_key,
      base_url=settings.glm_api_base,
      timeout=glm_timeout,
      temperature=settings.glm_temperature,
      max_retries=1,
    )

  if resolved_provider == "kimi":
    if not settings.kimi_api_key:
      raise ValueError("KIMI_API_KEY 未配置，无法调用 Kimi 模型")
    model_name = _resolve_kimi_model(variant)
    return ChatOpenAI(
      model=model_name,
      api_key=settings.kimi_api_key,
      base_url=settings.kimi_api_base,
      timeout=kimi_timeout,
      temperature=settings.kimi_temperature,
      max_retries=1,
    )

  raise ValueError(f"不支持的 LLM_PROVIDER: {resolved_provider}")
