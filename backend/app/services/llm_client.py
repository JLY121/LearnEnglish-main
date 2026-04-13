import json
import random
import time
from collections.abc import Iterator
from typing import Any

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage
from openai import APIConnectionError, APIError, APITimeoutError, RateLimitError
from pydantic import BaseModel, ValidationError

from app.core.logging import get_logger
from app.services.llm_factory import LLMProvider, LLMVariant, create_llm_by_provider


logger = get_logger(__name__)

# 429 / 引擎过载等为瞬时故障，有限次重试可显著提高文档改写等长链路成功率
_MAX_LLM_ATTEMPTS = 5
_LLM_BASE_DELAY_SEC = 2.0


def _is_transient_llm_error(exc: BaseException) -> bool:
  """是否适合稍后重试的 LLM 侧错误（限流、过载、网关类）。"""
  if isinstance(exc, (RateLimitError, APITimeoutError, APIConnectionError)):
    return True
  if isinstance(exc, APIError):
    status = getattr(exc, "status_code", None)
    if status in (429, 500, 502, 503, 504):
      return True
    text = str(exc).lower()
    if "engine_overloaded" in text or ("overloaded" in text and "try again" in text):
      return True
  return False


def _invoke_llm_with_retries(llm: Any, messages: list[BaseMessage], *, op: str) -> Any:
  """对 llm.invoke 做有限次重试，返回 LangChain 消息对象。"""
  last: BaseException | None = None
  for attempt in range(_MAX_LLM_ATTEMPTS):
    try:
      return llm.invoke(messages)
    except Exception as exc:
      if not _is_transient_llm_error(exc):
        raise
      last = exc
      if attempt >= _MAX_LLM_ATTEMPTS - 1:
        break
      delay = _LLM_BASE_DELAY_SEC * (2**attempt) + random.uniform(0, 0.5)
      logger.warning(
        "LLM %s 瞬时错误，第 %s/%s 次尝试失败，约 %.1fs 后重试: %s",
        op,
        attempt + 1,
        _MAX_LLM_ATTEMPTS,
        delay,
        exc,
      )
      time.sleep(delay)
  assert last is not None
  raise last


class LLMClient:
  def __init__(self) -> None:
    # 按 variant 缓存 ChatOpenAI，避免重复构造。
    self._llm_by_variant: dict[str, Any] = {}

  def _get_llm(
    self,
    *,
    provider: LLMProvider | None = None,
    variant: LLMVariant = "default",
    long_running: bool = False,
  ) -> Any:
    provider_key = provider or "default_provider"
    key = f"{provider_key}:{variant}:long" if long_running else f"{provider_key}:{variant}"
    if key not in self._llm_by_variant:
      self._llm_by_variant[key] = create_llm_by_provider(
        provider=provider,
        variant=variant,
        long_running=long_running,
      )
    return self._llm_by_variant[key]

  def stream_narrative(
    self,
    messages: list[BaseMessage],
    *,
    provider: LLMProvider | None = None,
    variant: LLMVariant = "default",
    long_running: bool = False,
  ) -> Iterator[str]:
    llm = self._get_llm(provider=provider, variant=variant, long_running=long_running)
    try:
      stream_iter = llm.stream(messages)
      for chunk in stream_iter:
        content = getattr(chunk, "content", None)
        if not content:
          continue
        if isinstance(content, str):
          yield content
        elif isinstance(content, list):
          for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
              text = part.get("text")
              if text:
                yield text
        else:
          yield str(content)
    except APITimeoutError as exc:
      raise ValueError("LLM 请求超时，请稍后重试（可适当增大超时时间）") from exc
    except APIConnectionError as exc:
      raise ValueError("LLM 网络连接失败，请检查所选提供商 API_BASE 或网络连通性") from exc
    except APIError as exc:
      raise ValueError(f"LLM 接口调用失败: {exc}") from exc

  def invoke_text(
    self,
    messages: list[BaseMessage],
    *,
    provider: LLMProvider | None = None,
    variant: LLMVariant = "default",
    long_running: bool = False,
  ) -> str:
    llm = self._get_llm(provider=provider, variant=variant, long_running=long_running)
    try:
      raw = _invoke_llm_with_retries(llm, messages, op="invoke_text").content
    except APITimeoutError as exc:
      raise ValueError("LLM 请求超时，请稍后重试（可适当增大超时时间）") from exc
    except APIConnectionError as exc:
      raise ValueError("LLM 网络连接失败，请检查所选提供商 API_BASE 或网络连通性") from exc
    except APIError as exc:
      raise ValueError(f"LLM 接口调用失败: {exc}") from exc
    if isinstance(raw, str):
      return raw.strip()
    if isinstance(raw, list):
      text_parts: list[str] = []
      for part in raw:
        if isinstance(part, dict) and part.get("type") == "text" and part.get("text"):
          text_parts.append(str(part["text"]))
      if text_parts:
        return "".join(text_parts).strip()
    return str(raw).strip()

  @staticmethod
  def _safe_json(raw: str) -> dict[str, Any]:
    text = raw.strip()
    if text.startswith("```"):
      text = text.strip("`")
      text = text.replace("json", "", 1).strip()
    return json.loads(text)

  def invoke_structured(
    self,
    *,
    system_prompt: str,
    user_prompt: str,
    schema_model: type[BaseModel],
    schema_hint: str,
    provider: LLMProvider | None = None,
    variant: LLMVariant = "default",
    long_running: bool = False,
  ) -> dict[str, Any]:
    llm = self._get_llm(provider=provider, variant=variant, long_running=long_running)

    messages = [
      SystemMessage(content=system_prompt),
      HumanMessage(
        content=f"{user_prompt}\n\n必须仅输出 JSON 对象，不得输出额外文本。\nJSON 结构要求：\n{schema_hint}",
      ),
    ]
    try:
      raw = _invoke_llm_with_retries(llm, messages, op="invoke_structured").content
    except APITimeoutError as exc:
      raise ValueError("LLM 请求超时，请稍后重试（可适当增大超时时间）") from exc
    except APIConnectionError as exc:
      raise ValueError("LLM 网络连接失败，请检查所选提供商 API_BASE 或网络连通性") from exc
    except APIError as exc:
      raise ValueError(f"LLM 接口调用失败: {exc}") from exc
    if not isinstance(raw, str):
      raise ValueError("LLM 返回内容格式异常")
    try:
      payload = self._safe_json(raw)
      return schema_model.model_validate(payload).model_dump()
    except (json.JSONDecodeError, ValidationError) as exc:
      logger.warning("Structured parse failed once, trying format repair: %s", exc)
      repair_messages = [
        SystemMessage(content=system_prompt),
        HumanMessage(
          content=(
            "请将下面内容修复为严格合法 JSON，并满足指定结构。只能返回 JSON 对象。\n"
            f"目标结构：\n{schema_hint}\n\n原始内容：\n{raw}"
          ),
        ),
      ]
      try:
        repaired = _invoke_llm_with_retries(llm, repair_messages, op="invoke_structured_repair").content
      except APITimeoutError as exc:
        raise ValueError("LLM 修复输出超时，请稍后重试") from exc
      except APIConnectionError as exc:
        raise ValueError("LLM 修复输出网络连接失败，请检查网络") from exc
      except APIError as exc:
        raise ValueError(f"LLM 修复输出失败: {exc}") from exc
      if not isinstance(repaired, str):
        raise ValueError("LLM 修复输出格式异常") from exc
      payload = self._safe_json(repaired)
      return schema_model.model_validate(payload).model_dump()
