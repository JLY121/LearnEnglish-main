import io
import re
from pathlib import Path

from docx import Document
from pypdf import PdfReader

from app.core.logging import get_logger


logger = get_logger(__name__)
TOKEN_PATTERN = re.compile(r"[A-Za-z]+(?:'[A-Za-z]+)?|\d+|[^\w\s]", re.UNICODE)
NO_SPACE_BEFORE = {".", ",", "!", "?", ";", ":", "%", ")", "]", "}", "”", "’", "\"", "'"}
NO_SPACE_AFTER = {"(", "[", "{", "“", "‘", "\"", "'"}


def extract_text_from_bytes(file_name: str, file_bytes: bytes) -> str:
  suffix = Path(file_name).suffix.lower()
  if suffix == ".txt":
    return file_bytes.decode("utf-8", errors="ignore")

  if suffix == ".pdf":
    reader = PdfReader(io.BytesIO(file_bytes))
    texts = [page.extract_text() or "" for page in reader.pages]
    return "\n".join(texts)

  if suffix in [".doc", ".docx"]:
    # .doc 旧格式无法直接解析，这里按 docx 尝试，失败将由上层捕获并反馈
    doc = Document(io.BytesIO(file_bytes))
    return "\n".join(paragraph.text for paragraph in doc.paragraphs)

  raise ValueError("暂不支持该文件类型，仅支持 TXT/PDF/DOCX")


def _normalize_paragraphs(text: str) -> list[str]:
  lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
  paragraphs: list[str] = []
  chunk: list[str] = []
  for line in lines:
    stripped = line.strip()
    if stripped:
      chunk.append(stripped)
      continue
    if chunk:
      paragraphs.append(" ".join(chunk))
      chunk = []
  if chunk:
    paragraphs.append(" ".join(chunk))
  return paragraphs

# 构建文档段落，返回段落列表和总词数
def build_document_paragraphs(text: str) -> tuple[list[dict[str, int | list[dict[str, int | str | bool]]]], int]:
  paragraphs_text = _normalize_paragraphs(text)
  if not paragraphs_text:
    return [], 0

  token_idx = 1
  paragraphs: list[dict[str, int | list[dict[str, int | str | bool]]]] = []
  for paragraph_idx, paragraph in enumerate(paragraphs_text, start=1):
    words = TOKEN_PATTERN.findall(paragraph)
    runs: list[dict[str, int | str | bool]] = []
    # 
    for index, word in enumerate(words):
      next_word = words[index + 1] if index + 1 < len(words) else None
      trailing = ""
      if next_word is not None and next_word not in NO_SPACE_BEFORE and word not in NO_SPACE_AFTER:
        trailing = " "
      runs.append(
        {
          "idx": token_idx,
          "word": word,
          "clickable": True, # 是否可点击
          "trailing": trailing, # 后缀
        }
      )
      token_idx += 1
    if runs:
      paragraphs.append({"paragraph_idx": paragraph_idx, "runs": runs})

  total_tokens = token_idx - 1
  logger.info("Parsed document paragraphs: total_paragraphs=%s total_tokens=%s", len(paragraphs), total_tokens)
  return paragraphs, total_tokens


def paragraphs_to_plain_text(paragraphs: list[dict[str, int | list[dict[str, int | str | bool]]]]) -> str:
  """将 Mongo 中存储的段落 runs 还原为可读纯文本（段落间空行）。"""
  blocks: list[str] = []
  for paragraph in paragraphs:
    runs = paragraph.get("runs", [])
    if not isinstance(runs, list):
      continue
    line = "".join(f"{run.get('word', '')}{run.get('trailing', '')}" for run in runs)
    stripped = line.strip()
    if stripped:
      blocks.append(stripped)
  return "\n\n".join(blocks)


def build_preview_from_paragraphs(
  paragraphs: list[dict[str, int | list[dict[str, int | str | bool]]]],
  max_length: int = 120,
) -> str:
  parts: list[str] = []
  for paragraph in paragraphs:
    runs = paragraph.get("runs", [])
    if not isinstance(runs, list):
      continue
    paragraph_text = "".join(f"{run.get('word', '')}{run.get('trailing', '')}" for run in runs).strip()
    if paragraph_text:
      parts.append(paragraph_text)
    joined = " ".join(parts).strip()
    if len(joined) >= max_length:
      return joined[:max_length]
  return " ".join(parts).strip()[:max_length]

