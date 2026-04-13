"""多轮会话 LangGraph：加载上下文 -> 生成回复 -> 持久化。"""

from __future__ import annotations

from typing import Any

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langgraph.graph import END, StateGraph
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.chat_conversation import ChatConversation
from app.models.chat_message import ChatMessage
from app.schemas.chat import ChatProvider
from app.services.llm_client import LLMClient

CHAT_SYSTEM_PROMPT = (
  "你是一名英语学习助手。请基于用户问题给出准确、可执行、结构清晰的建议。"
  "默认使用中文解释，涉及英文学习内容时可给出英文示例。"
)
CONTEXT_WINDOW = 12


def _load_recent_messages(db: Session, conversation_id: int) -> list[ChatMessage]:
  rows = db.scalars(
    select(ChatMessage)
    .where(ChatMessage.conversation_id == conversation_id)
    .order_by(ChatMessage.id.desc())
    .limit(CONTEXT_WINDOW),
  ).all()
  rows.reverse()
  return rows


def _to_langchain_messages(history: list[ChatMessage]) -> list[BaseMessage]:
  messages: list[BaseMessage] = [SystemMessage(content=CHAT_SYSTEM_PROMPT)]
  for item in history:
    if item.role == "assistant":
      messages.append(AIMessage(content=item.content))
    elif item.role == "user":
      messages.append(HumanMessage(content=item.content))
  return messages


def run_chat_conversation_graph(
  *,
  db: Session,
  llm_client: LLMClient,
  conversation: ChatConversation,
  provider: ChatProvider,
) -> ChatMessage:
  def node_load_context(state: dict[str, Any]) -> dict[str, Any]:
    history = _load_recent_messages(db, conversation.id)
    return {"history": history}

  def node_generate_reply(state: dict[str, Any]) -> dict[str, Any]:
    history: list[ChatMessage] = state.get("history", [])
    messages = _to_langchain_messages(history)
    assistant_content = llm_client.invoke_text(
      messages,
      provider=provider,
      variant="default",
      long_running=False,
    )
    if not assistant_content:
      assistant_content = "抱歉，我暂时没有生成到有效回复，请稍后再试。"
    return {"assistant_content": assistant_content}

  def node_persist_assistant(state: dict[str, Any]) -> dict[str, Any]:
    assistant = ChatMessage(
      conversation_id=conversation.id,
      role="assistant",
      content=state["assistant_content"],
      meta_info={"provider": provider},
    )
    db.add(assistant)
    db.commit()
    db.refresh(assistant)
    return {"assistant_message": assistant}

  graph = StateGraph(dict)
  graph.add_node("load_context", node_load_context)
  graph.add_node("generate_reply", node_generate_reply)
  graph.add_node("persist_assistant", node_persist_assistant)
  graph.set_entry_point("load_context")
  graph.add_edge("load_context", "generate_reply")
  graph.add_edge("generate_reply", "persist_assistant")
  graph.add_edge("persist_assistant", END)
  app = graph.compile()
  result = app.invoke({})
  return result["assistant_message"]
