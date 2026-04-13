"""文档改写 LangGraph：评估 CEFR → 比较升降级 → 改写 → 语法微调。"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

from langgraph.graph import END, StateGraph

from app.core.logging import get_logger
from app.schemas.document_rewrite import DocumentCefrEvaluation, FullTextPayload
from app.services.llm_client import LLMClient

logger = get_logger(__name__)

CEFR_ORDER: dict[str, int] = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 6}

CEFR_LEVELS: tuple[str, ...] = ("A1", "A2", "B1", "B2", "C1", "C2")


def next_cefr_level(level: str) -> str | None:
  idx = CEFR_ORDER.get(level)
  if idx is None or idx >= 6:
    return None
  return CEFR_LEVELS[idx]


def compare_levels(document_cefr: str, user_cefr: str) -> str:
  d = CEFR_ORDER.get(document_cefr, 3)
  u = CEFR_ORDER.get(user_cefr, 3)
  if d > u:
    return "downgrade"
  if d < u:
    return "upgrade"
  return "match"


EVAL_SYSTEM = (
  "你是 CEFR 英语难度评定专家。仅根据给定英文正文判断其整体语言难度对应一个 CEFR 等级。"
  "不要输出解释，只输出要求的 JSON。"
)

REWRITE_SYSTEM = (
  "你是专业英语教材编辑。在严格保持原文信息、论点与结构的前提下改写英文。"
  "不得删减关键信息，不得改变作者意图。"
)

GRAMMAR_SYSTEM = (
  "你是英语校对编辑。仅修正语法、拼写与明显不当用词，保持原意与段落结构；"
  "禁止大幅重写或增删内容。"
)


def _eval_schema_hint() -> str:
  return '{"document_cefr":"B2","confidence":0.85}'


def _text_schema_hint() -> str:
  return '{"text":"..."}'


def step_evaluate(state: dict[str, Any], llm_client: LLMClient) -> dict[str, Any]:
  source_text = state["source_text"]
  user_cefr = state["user_cefr"]
  data = llm_client.invoke_structured(
    system_prompt=EVAL_SYSTEM,
    user_prompt=f"【英文正文】\n{source_text}",
    schema_model=DocumentCefrEvaluation,
    schema_hint=_eval_schema_hint(),
    variant="fast",
    long_running=True,
  )
  ev = DocumentCefrEvaluation.model_validate(data)
  direction = compare_levels(ev.document_cefr, user_cefr)
  logger.info(
    "Document CEFR evaluated: doc=%s user=%s direction=%s",
    ev.document_cefr,
    user_cefr,
    direction,
  )
  return {
    "document_cefr": ev.document_cefr,
    "eval_confidence": ev.confidence,
    "direction": direction,
  }


def step_rewrite(state: dict[str, Any], llm_client: LLMClient) -> dict[str, Any]:
  source_text = state["source_text"]
  user_cefr = state["user_cefr"]
  document_cefr = state["document_cefr"]
  direction = state["direction"]
  next_lv = next_cefr_level(user_cefr)
  challenge_hint = ""
  if direction == "downgrade":
    challenge_hint = (
      "本次为降级简化：优先可读性，不要刻意加入超纲难词；保持句长与词汇在用户水平附近。"
    )
  elif next_lv:
    challenge_hint = (
      f"在全文词汇量中，自然融入少量（合计少于全文可计词数的 3%）"
      f"略高于用户当前等级（{user_cefr}）的表达，可来自 {next_lv} 等级常见词汇或短语；"
      "不要堆砌、不要为凑比例而生硬插入。"
    )
  else:
    challenge_hint = "用户已为 C2，仅保持文体与信息，不再刻意加入更难词汇。"

  direction_cn = {"upgrade": "升级", "downgrade": "降级", "match": "对齐用户水平"}[direction]
  user_prompt = (
    f"【用户目标 CEFR】{user_cefr}\n"
    f"【当前文档评定 CEFR】{document_cefr}\n"
    f"【改写方向】{direction_cn}（{direction}）\n"
    f"{challenge_hint}\n\n"
    f"【原文】\n{source_text}\n\n"
    "请输出改写后的完整英文正文（JSON 的 text 字段）。保留段落，用空行分隔段落。"
  )
  data = llm_client.invoke_structured(
    system_prompt=REWRITE_SYSTEM,
    user_prompt=user_prompt,
    schema_model=FullTextPayload,
    schema_hint=_text_schema_hint(),
    variant="default",
    long_running=True,
  )
  payload = FullTextPayload.model_validate(data)
  return {"rewritten_text": payload.text.strip()}


def step_grammar(state: dict[str, Any], llm_client: LLMClient) -> dict[str, Any]:
  draft = state["rewritten_text"]
  data = llm_client.invoke_structured(
    system_prompt=GRAMMAR_SYSTEM,
    user_prompt=f"【待校对正文】\n{draft}",
    schema_model=FullTextPayload,
    schema_hint=_text_schema_hint(),
    variant="default",
    long_running=True,
  )
  payload = FullTextPayload.model_validate(data)
  return {"final_text": payload.text.strip()}


def merge_state(state: dict[str, Any], update: dict[str, Any]) -> dict[str, Any]:
  merged = {**state, **update}
  return merged


def run_document_rewrite_pipeline(
  *,
  source_text: str,
  user_cefr: str,
  llm_client: LLMClient,
  on_stage: Callable[[str], None] | None = None,
) -> dict[str, Any]:
  """顺序执行三步；on_stage 依次收到 evaluating、rewriting、grammar_checking。"""
  state: dict[str, Any] = {"source_text": source_text, "user_cefr": user_cefr}
  if on_stage:
    on_stage("evaluating")
  state = merge_state(state, step_evaluate(state, llm_client))
  if on_stage:
    on_stage("rewriting")
  state = merge_state(state, step_rewrite(state, llm_client))
  if on_stage:
    on_stage("grammar_checking")
  state = merge_state(state, step_grammar(state, llm_client))
  return state


def build_document_rewrite_graph(llm_client: LLMClient) -> Any:
  """编译 LangGraph，invoke 时传入 source_text、user_cefr。"""

  def node_evaluate(state: dict[str, Any]) -> dict[str, Any]:
    return step_evaluate(state, llm_client)

  def node_rewrite(state: dict[str, Any]) -> dict[str, Any]:
    return step_rewrite(state, llm_client)

  def node_grammar(state: dict[str, Any]) -> dict[str, Any]:
    return step_grammar(state, llm_client)

  graph = StateGraph(dict)
  graph.add_node("evaluate", node_evaluate)
  graph.add_node("rewrite", node_rewrite)
  graph.add_node("grammar", node_grammar)
  graph.set_entry_point("evaluate")
  graph.add_edge("evaluate", "rewrite")
  graph.add_edge("rewrite", "grammar")
  graph.add_edge("grammar", END)
  return graph.compile()


def run_document_rewrite_graph(
  *,
  source_text: str,
  user_cefr: str,
  llm_client: LLMClient,
) -> dict[str, Any]:
  """执行改写图，返回最终 final_text 及中间元数据。"""
  app = build_document_rewrite_graph(llm_client)
  return app.invoke({"source_text": source_text, "user_cefr": user_cefr})
