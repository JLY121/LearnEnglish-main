from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.logging import get_logger
from app.core.config import settings
from app.db.session import get_db
from app.models.chat_conversation import ChatConversation
from app.models.chat_message import ChatMessage
from app.models.document_task import DocumentTask
from app.models.learning_session import LearningSession
from app.models.user import User
from app.schemas.chat import (
  ChatConversationCreateRequest,
  ChatConversationResponse,
  ChatConvertToLearningResponse,
  ChatProviderOption,
  ChatMessageCreateRequest,
  ChatMessageResponse,
  ChatProvider,
)
from app.schemas.document import TASK_STATUS_PROCESSING
from app.services.llm_client import LLMClient
from app.tasks.document_tasks import process_document_task_job

router = APIRouter(prefix="/chat", tags=["chat"])
logger = get_logger(__name__)
llm_client = LLMClient()
CONTEXT_WINDOW = 12


def _sse_data(obj: dict[str, Any]) -> str:
  return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"


@router.get("/providers", response_model=list[ChatProviderOption])
def get_chat_providers(
  current_user: User = Depends(get_current_user),
):
  _ = current_user
  return [
    ChatProviderOption(
      provider="glm",
      label="GLM",
      model=settings.glm_model,
      enabled=bool(settings.glm_api_key),
    ),
    ChatProviderOption(
      provider="kimi",
      label="Kimi",
      model=settings.kimi_model,
      enabled=bool(settings.kimi_api_key),
    ),
  ]


def _require_conversation(db: Session, conversation_id: int, user_id: int) -> ChatConversation:
  conversation = db.scalar(
    select(ChatConversation).where(
      ChatConversation.id == conversation_id,
      ChatConversation.user_id == user_id,
      ChatConversation.deleted_at.is_(None),
    ),
  )
  if conversation is None:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="会话不存在")
  return conversation


def _serialize_message(message: ChatMessage) -> ChatMessageResponse:
  return ChatMessageResponse(
    id=message.id,
    role=message.role,  # type: ignore[arg-type]
    content=message.content,
    created_at=message.created_at,
  )


def _serialize_conversation(db: Session, conversation: ChatConversation) -> ChatConversationResponse:
  messages = db.scalars(
    select(ChatMessage).where(ChatMessage.conversation_id == conversation.id).order_by(ChatMessage.id.asc()),
  ).all()
  return ChatConversationResponse(
    id=conversation.id,
    provider=conversation.provider,  # type: ignore[arg-type]
    title=conversation.title,
    created_at=conversation.created_at,
    updated_at=conversation.updated_at,
    messages=[_serialize_message(item) for item in messages],
  )


def _normalize_user_message(raw: str) -> str:
  message = raw.strip()
  if not message:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="提问内容不能为空")
  return message


def _ensure_provider_enabled(provider: ChatProvider) -> None:
  if provider == "glm" and not settings.glm_api_key:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="GLM 未配置，暂不可用")
  if provider == "kimi" and not settings.kimi_api_key:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Kimi 未配置，暂不可用")


def _build_conversation_title(message: str) -> str:
  compact = " ".join(message.split())
  return compact[:40] if len(compact) > 40 else compact


def _create_learning_from_text(*, db: Session, user_id: int, title: str, text_content: str) -> tuple[int, int, str]:
  session = LearningSession(
    user_id=user_id,
    title=title,
    preview=text_content[:120],
    status=TASK_STATUS_PROCESSING,
  )
  db.add(session)
  db.flush()

  task = DocumentTask(
    user_id=user_id,
    session_id=session.id,
    title=title,
    source_type="text",
    file_name=None,
    minio_object_key=None,
    status=TASK_STATUS_PROCESSING,
  )
  db.add(task)
  db.flush()

  session.current_task_id = task.id
  db.commit()
  db.refresh(task)
  db.refresh(session)

  try:
    process_document_task_job.delay(
      task_id=task.id,
      user_id=user_id,
      title=title,
      source_type="text",
      file_name=None,
      minio_object_key=None,
      text_content=text_content,
    )
  except Exception as exc:  # noqa: BLE001
    logger.exception("Create learning from chat failed to enqueue: task_id=%s user_id=%s", task.id, user_id)
    task.status = "上传/解析失败，请重试"
    task.error_message = f"任务投递失败: {exc}"
    session.status = "上传/解析失败，请重试"
    db.commit()
    raise HTTPException(status_code=500, detail="学习内容创建失败，请稍后重试") from exc
  return task.id, session.id, task.status


@router.post("/conversations", response_model=ChatConversationResponse, status_code=status.HTTP_201_CREATED)
def create_conversation(
  payload: ChatConversationCreateRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  user_message = _normalize_user_message(payload.message)
  provider: ChatProvider = payload.provider
  _ensure_provider_enabled(provider)
  conversation = ChatConversation(
    user_id=current_user.id,
    provider=provider,
    title=_build_conversation_title(user_message),
  )
  db.add(conversation)
  db.flush()

  first_message = ChatMessage(
    conversation_id=conversation.id,
    role="user",
    content=user_message,
    meta_info={"provider": provider},
  )
  db.add(first_message)
  db.commit()
  db.refresh(conversation)
  db.refresh(first_message)

  logger.info("Chat conversation created: user_id=%s conversation_id=%s", current_user.id, conversation.id)
  return _serialize_conversation(db, conversation)


@router.get("/conversations/{conversation_id}", response_model=ChatConversationResponse)
def get_conversation(
  conversation_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  conversation = _require_conversation(db, conversation_id, current_user.id)
  return _serialize_conversation(db, conversation)


@router.post("/conversations/{conversation_id}/messages", response_model=ChatConversationResponse)
def append_message(
  conversation_id: int,
  payload: ChatMessageCreateRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  conversation = _require_conversation(db, conversation_id, current_user.id)
  user_message = _normalize_user_message(payload.message)
  provider: ChatProvider = payload.provider or conversation.provider  # type: ignore[assignment]
  _ensure_provider_enabled(provider)
  conversation.provider = provider

  message = ChatMessage(
    conversation_id=conversation.id,
    role="user",
    content=user_message,
    meta_info={"provider": provider},
  )
  db.add(message)
  db.commit()
  db.refresh(conversation)

  logger.info("Chat message appended: user_id=%s conversation_id=%s", current_user.id, conversation.id)
  return _serialize_conversation(db, conversation)


def _load_recent_messages(db: Session, conversation_id: int) -> list[ChatMessage]:
  rows = db.scalars(
    select(ChatMessage)
    .where(ChatMessage.conversation_id == conversation_id)
    .order_by(ChatMessage.id.desc())
    .limit(CONTEXT_WINDOW),
  ).all()
  rows.reverse()
  return rows


def _to_langchain_messages(history: list[ChatMessage]) -> list[Any]:
  # 复用 llm_client.stream_narrative 接口，传入 langchain messages。
  from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

  system_prompt = (
    "你是一名英语学习助手。请基于用户问题给出准确、可执行、结构清晰的建议。"
    "默认使用中文解释，涉及英文学习内容时可给出英文示例。"
  )
  messages: list[Any] = [SystemMessage(content=system_prompt)]
  for item in history:
    if item.role == "assistant":
      messages.append(AIMessage(content=item.content))
    elif item.role == "user":
      messages.append(HumanMessage(content=item.content))
  return messages


@router.post("/conversations/{conversation_id}/messages/stream", status_code=status.HTTP_200_OK)
def stream_assistant_reply(
  conversation_id: int,
  payload: ChatMessageCreateRequest,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  conversation = _require_conversation(db, conversation_id, current_user.id)
  user_message = _normalize_user_message(payload.message)
  provider: ChatProvider = payload.provider or conversation.provider  # type: ignore[assignment]
  _ensure_provider_enabled(provider)
  conversation.provider = provider

  user_row = ChatMessage(
    conversation_id=conversation.id,
    role="user",
    content=user_message,
    meta_info={"provider": provider},
  )
  db.add(user_row)
  db.commit()
  db.refresh(user_row)

  def event_gen() -> Iterator[str]:
    try:
      history = _load_recent_messages(db, conversation.id)
      messages = _to_langchain_messages(history)
      parts: list[str] = []
      for chunk in llm_client.stream_narrative(messages, provider=provider):
        parts.append(chunk)
        yield _sse_data({"type": "chunk", "text": chunk})
      full_text = "".join(parts).strip()
      if not full_text:
        yield _sse_data({"type": "error", "detail": "LLM 未返回有效回复"})
        return
      assistant = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=full_text,
        meta_info={"provider": provider, "reply_to": user_row.id},
      )
      db.add(assistant)
      db.commit()
      db.refresh(assistant)
      yield _sse_data(
        {
          "type": "complete",
          "conversation_id": conversation.id,
          "user_message_id": user_row.id,
          "assistant_message_id": assistant.id,
        },
      )
    except ValueError as exc:
      yield _sse_data({"type": "error", "detail": str(exc)})
    except Exception as exc:  # noqa: BLE001
      logger.exception("Chat stream failed: conversation_id=%s user_id=%s", conversation.id, current_user.id)
      yield _sse_data({"type": "error", "detail": f"对话生成失败: {exc}"})

  return StreamingResponse(
    event_gen(),
    media_type="text/event-stream",
    headers={
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  )


@router.post("/conversations/{conversation_id}/reply/stream", status_code=status.HTTP_200_OK)
def stream_reply_for_latest_user_message(
  conversation_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  conversation = _require_conversation(db, conversation_id, current_user.id)
  provider: ChatProvider = conversation.provider  # type: ignore[assignment]
  _ensure_provider_enabled(provider)

  latest = db.scalars(
    select(ChatMessage)
    .where(ChatMessage.conversation_id == conversation.id)
    .order_by(ChatMessage.id.desc())
    .limit(2),
  ).all()
  if not latest:
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="会话暂无可回复的消息")
  latest_message = latest[0]
  if latest_message.role != "user":
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="最新一条消息不是用户消息，无法生成回复")
  if len(latest) >= 2 and latest[0].role == "user" and latest[1].role == "assistant":
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="该用户消息已生成过回复")
  user_row = latest_message

  def event_gen() -> Iterator[str]:
    try:
      history = _load_recent_messages(db, conversation.id)
      messages = _to_langchain_messages(history)
      parts: list[str] = []
      for chunk in llm_client.stream_narrative(messages, provider=provider):
        parts.append(chunk)
        yield _sse_data({"type": "chunk", "text": chunk})
      full_text = "".join(parts).strip()
      if not full_text:
        yield _sse_data({"type": "error", "detail": "LLM 未返回有效回复"})
        return
      assistant = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=full_text,
        meta_info={"provider": provider, "reply_to": user_row.id},
      )
      db.add(assistant)
      db.commit()
      db.refresh(assistant)
      yield _sse_data(
        {
          "type": "complete",
          "conversation_id": conversation.id,
          "user_message_id": user_row.id,
          "assistant_message_id": assistant.id,
        },
      )
    except ValueError as exc:
      yield _sse_data({"type": "error", "detail": str(exc)})
    except Exception as exc:  # noqa: BLE001
      logger.exception("Chat reply stream failed: conversation_id=%s user_id=%s", conversation.id, current_user.id)
      yield _sse_data({"type": "error", "detail": f"对话生成失败: {exc}"})

  return StreamingResponse(
    event_gen(),
    media_type="text/event-stream",
    headers={
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no",
    },
  )


@router.post(
  "/conversations/{conversation_id}/messages/{message_id}/convert-to-learning",
  response_model=ChatConvertToLearningResponse,
)
def convert_message_to_learning(
  conversation_id: int,
  message_id: int,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  conversation = _require_conversation(db, conversation_id, current_user.id)
  message = db.scalar(
    select(ChatMessage).where(
      ChatMessage.id == message_id,
      ChatMessage.conversation_id == conversation.id,
    ),
  )
  if message is None:
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="消息不存在")
  if message.role != "assistant":
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="仅支持将助手回复转为学习内容")
  content = message.content.strip()
  if not content:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="消息内容为空，无法转为学习内容")

  title = (conversation.title or "问答助手学习内容").strip()[:50] or "问答助手学习内容"
  task_id, learning_item_id, task_status = _create_learning_from_text(
    db=db,
    user_id=current_user.id,
    title=title,
    text_content=content,
  )
  return ChatConvertToLearningResponse(
    task_id=task_id,
    learning_item_id=learning_item_id,
    status=task_status,
  )
