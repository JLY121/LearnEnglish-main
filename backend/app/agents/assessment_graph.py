from typing import Any, Literal

from langchain_core.messages import BaseMessage, HumanMessage, SystemMessage

from app.schemas.assessment import AssessmentInputs, EstimateMetrics
from app.services.llm_client import LLMClient

NARRATIVE_SYSTEM_PROMPT = (
  "你是一位拥有20年经验的雅思/托福及CEFR标准英语教研专家。"
  "你只根据用户提供的学历、标准化英语成绩/背景说明，以及其自愿补充的英语能力自述进行评估与写作。"
  "不要臆测用户未提供的信息；若信息不足，请在分析中明确说明并采用保守判断。"
  "输出为面向学习者的简体中文长文，结构清晰、专业且易懂。"
)

METRICS_SYSTEM_PROMPT = (
  "你是一位严谨的 CEFR 等级评定专家。"
  "请仅根据给定的【评估依据】与【已生成的中文评估报告正文】，输出严格的 JSON 对象，"
  "包含 estimated_cefr、confidence（0~1）、recommended_start_level。"
  "recommended_start_level 通常与 estimated_cefr 一致，除非报告明确建议从更低等级开始系统学习。"
)


def build_narrative_messages(inputs: AssessmentInputs) -> list[BaseMessage]:
  payload = inputs.model_dump(exclude_none=True)
  user_prompt = (
    "请根据以下【仅限】三项信息，撰写一份详细的中文英语能力评估报告（纯文本，不要使用 JSON）。\n"
    "报告必须包含三个层次，可使用小标题或【】分段：\n"
    "1. 数据锚定：明确写出你参考了哪些已提供信息（学历、英语背景/成绩、可选的自述）。\n"
    "2. 深度剖析：基于上述信息分析词汇、语法、阅读/听力等可推断能力；信息不足处请说明保守估计原因。\n"
    "3. 定级结论与 CEFR 科普：给出你倾向的 CEFR 等级区间判断，并通俗解释该等级含义；若口语/写作样本缺失，说明保守性。\n\n"
    f"【用户提供的信息】：\n{payload}\n"
  )
  return [
    SystemMessage(content=NARRATIVE_SYSTEM_PROMPT),
    HumanMessage(content=user_prompt),
  ]


def build_metrics_user_prompt(*, inputs: AssessmentInputs, narrative_text: str) -> str:
  payload = inputs.model_dump(exclude_none=True)
  return (
    "【评估依据（仅含学历、英语背景与可选自述，不含学习目标与阅读偏好）】\n"
    f"{payload}\n\n"
    "【已生成的中文评估报告正文】\n"
    f"{narrative_text}\n\n"
    "请输出 JSON，字段：estimated_cefr（A1-C2）、confidence（0-1 小数）、recommended_start_level（A1-C2）。"
    "必须仅输出 JSON 对象，不得输出额外文本。"
  )


def metrics_schema_hint() -> str:
  return '{"estimated_cefr":"B1","confidence":0.85,"recommended_start_level":"B1"}'


def run_metrics_phase(
  *,
  inputs: AssessmentInputs,
  narrative_text: str,
  llm_client: LLMClient,
) -> EstimateMetrics:
  user_prompt = build_metrics_user_prompt(inputs=inputs, narrative_text=narrative_text)
  data = llm_client.invoke_structured(
    system_prompt=METRICS_SYSTEM_PROMPT,
    user_prompt=user_prompt,
    schema_model=EstimateMetrics,
    schema_hint=metrics_schema_hint(),
  )
  return EstimateMetrics.model_validate(data)


def run_assessment_sync(*, inputs: AssessmentInputs, llm_client: LLMClient) -> dict[str, Any]:
  messages = build_narrative_messages(inputs)
  narrative = "".join(llm_client.stream_narrative(messages))
  narrative = narrative.strip()
  if not narrative:
    raise ValueError("LLM 未返回有效评估正文")
  metrics = run_metrics_phase(inputs=inputs, narrative_text=narrative, llm_client=llm_client)
  return {
    "estimated_cefr": metrics.estimated_cefr,
    "confidence": metrics.confidence,
    "reasoning_summary": narrative,
    "recommended_start_level": metrics.recommended_start_level,
  }


def run_assessment_graph(
  *,
  operation: Literal["estimate"],
  payload: dict[str, Any],
  llm_client: LLMClient,
) -> dict[str, Any]:
  if operation != "estimate":
    raise ValueError("仅支持初始预估流程")
  inputs = AssessmentInputs.model_validate(payload)
  return run_assessment_sync(inputs=inputs, llm_client=llm_client)
