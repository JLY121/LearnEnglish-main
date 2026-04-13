import json
from datetime import datetime, timezone
from functools import lru_cache

from pymongo import MongoClient
from pymongo.collection import Collection

from app.core.config import settings
from app.core.logging import get_logger


logger = get_logger(__name__)


def _paragraphs_json(paragraphs: object) -> str:
  return json.dumps(paragraphs, ensure_ascii=False, sort_keys=True)


def _paragraphs_equal(a: object, b: object) -> bool:
  if a is None or b is None:
    return False
  return _paragraphs_json(a) == _paragraphs_json(b)


@lru_cache
def get_mongo_client() -> MongoClient:
  return MongoClient(settings.mongo_url)


def get_results_collection() -> Collection:
  client = get_mongo_client()
  return client[settings.mongo_db]["document_results"]


def save_document_result(
  *,
  task_id: int,
  user_id: int,
  title: str,
  paragraphs: list[dict[str, int | list[dict[str, int | str | bool]]]],
  total_tokens: int,
) -> None:
  collection = get_results_collection()
  collection.replace_one(
    {"task_id": task_id, "user_id": user_id},
    {
      "task_id": task_id,
      "user_id": user_id,
      "title": title,
      "paragraphs": paragraphs,
      "total_paragraphs": len(paragraphs),
      "total_tokens": total_tokens,
      "updated_at": datetime.now(timezone.utc),
    },
    upsert=True,
  )
  logger.info(
    "Saved parsed result into MongoDB: task_id=%s total_paragraphs=%s total_tokens=%s",
    task_id,
    len(paragraphs),
    total_tokens,
  )


def get_document_result_page(
  *,
  task_id: int,
  user_id: int,
  page: int,
  page_size: int,
) -> tuple[list[dict[str, int | list[dict[str, int | str | bool]]]], int, int]:
  collection = get_results_collection()
  offset = (page - 1) * page_size
  doc = collection.find_one(
    {"task_id": task_id, "user_id": user_id},
    projection={
      "_id": 0,
      "total_tokens": 1,
      "total_paragraphs": 1,
      "paragraphs": {"$slice": [offset, page_size]},
    },
  )
  if doc is None:
    return [], 0, 0
  return (
    doc.get("paragraphs", []),
    int(doc.get("total_paragraphs", 0)),
    int(doc.get("total_tokens", 0)),
  )


def get_document_result_doc(*, task_id: int, user_id: int) -> dict | None:
  collection = get_results_collection()
  return collection.find_one({"task_id": task_id, "user_id": user_id}, projection={"_id": 0})


def has_restorable_baseline(*, task_id: int, user_id: int) -> bool:
  collection = get_results_collection()
  doc = collection.find_one(
    {"task_id": task_id, "user_id": user_id},
    projection={"baseline_paragraphs": 1},
  )
  return bool(doc and doc.get("baseline_paragraphs"))


def maybe_backfill_last_rewritten(*, task_id: int, user_id: int) -> None:
  """旧数据：有 baseline 且当前正文与 baseline 不同但尚未存 last_rewritten 时补全。"""
  collection = get_results_collection()
  doc = collection.find_one({"task_id": task_id, "user_id": user_id})
  if not doc or doc.get("last_rewritten_paragraphs"):
    return
  baseline = doc.get("baseline_paragraphs")
  if not baseline:
    return
  paragraphs = doc.get("paragraphs") or []
  if _paragraphs_equal(paragraphs, baseline):
    return
  collection.update_one(
    {"task_id": task_id, "user_id": user_id},
    {
      "$set": {
        "last_rewritten_paragraphs": paragraphs,
        "last_rewritten_total_tokens": int(doc.get("total_tokens", 0)),
        "last_rewritten_total_paragraphs": len(paragraphs),
        "rewrite_view": "rewrite",
        "updated_at": datetime.now(timezone.utc),
      }
    },
  )
  logger.info("Backfilled last_rewritten for task_id=%s user_id=%s", task_id, user_id)


def get_rewrite_view_flags(*, task_id: int, user_id: int) -> tuple[bool, bool]:
  """返回 (viewing_rewritten, has_rewritten_snapshot)。"""
  maybe_backfill_last_rewritten(task_id=task_id, user_id=user_id)
  collection = get_results_collection()
  doc = collection.find_one(
    {"task_id": task_id, "user_id": user_id},
    projection={
      "paragraphs": 1,
      "baseline_paragraphs": 1,
      "last_rewritten_paragraphs": 1,
      "rewrite_view": 1,
    },
  )
  if not doc:
    return False, False
  last_rw = doc.get("last_rewritten_paragraphs")
  has_snapshot = bool(last_rw)
  if not has_snapshot:
    return False, False
  rv = doc.get("rewrite_view")
  paragraphs = doc.get("paragraphs") or []
  baseline = doc.get("baseline_paragraphs")
  if rv == "rewrite":
    return True, True
  if rv == "baseline":
    return False, True
  if baseline is not None and last_rw is not None:
    if _paragraphs_equal(paragraphs, last_rw):
      return True, True
    if _paragraphs_equal(paragraphs, baseline):
      return False, True
  return False, True


def ensure_baseline_snapshot(*, task_id: int, user_id: int) -> None:
  """首次改写前将当前正文快照为 baseline，便于恢复原文。"""
  collection = get_results_collection()
  doc = collection.find_one({"task_id": task_id, "user_id": user_id})
  if not doc or doc.get("baseline_paragraphs"):
    return
  paragraphs = doc.get("paragraphs") or []
  collection.update_one(
    {"task_id": task_id, "user_id": user_id},
    {
      "$set": {
        "baseline_paragraphs": paragraphs,
        "baseline_total_tokens": int(doc.get("total_tokens", 0)),
        "baseline_total_paragraphs": int(doc.get("total_paragraphs", len(paragraphs))),
      }
    },
  )
  logger.info("Baseline snapshot saved for task_id=%s user_id=%s", task_id, user_id)


def update_document_paragraphs_after_rewrite(
  *,
  task_id: int,
  user_id: int,
  paragraphs: list[dict[str, int | list[dict[str, int | str | bool]]]],
  total_tokens: int,
  last_rewrite_job_id: int | None = None,
) -> None:
  collection = get_results_collection()
  payload: dict[str, int | list | datetime | str] = {
    "paragraphs": paragraphs,
    "total_paragraphs": len(paragraphs),
    "total_tokens": total_tokens,
    "last_rewritten_paragraphs": paragraphs,
    "last_rewritten_total_tokens": total_tokens,
    "last_rewritten_total_paragraphs": len(paragraphs),
    "rewrite_view": "rewrite",
    "updated_at": datetime.now(timezone.utc),
  }
  if last_rewrite_job_id is not None:
    payload["last_rewrite_job_id"] = last_rewrite_job_id
  collection.update_one({"task_id": task_id, "user_id": user_id}, {"$set": payload})
  logger.info(
    "Document paragraphs updated after rewrite: task_id=%s paragraphs=%s tokens=%s",
    task_id,
    len(paragraphs),
    total_tokens,
  )


def restore_baseline_to_current(*, task_id: int, user_id: int) -> bool:
  collection = get_results_collection()
  doc = collection.find_one({"task_id": task_id, "user_id": user_id})
  if not doc:
    return False
  baseline = doc.get("baseline_paragraphs")
  if not baseline:
    return False
  collection.update_one(
    {"task_id": task_id, "user_id": user_id},
    {
      "$set": {
        "paragraphs": baseline,
        "total_tokens": int(doc.get("baseline_total_tokens", 0)),
        "total_paragraphs": int(doc.get("baseline_total_paragraphs", len(baseline))),
        "rewrite_view": "baseline",
        "updated_at": datetime.now(timezone.utc),
      }
    },
  )
  logger.info("Restored baseline document for task_id=%s user_id=%s", task_id, user_id)
  return True


def switch_to_rewritten_view(*, task_id: int, user_id: int) -> bool:
  """将当前正文切换为最近一次改写稿（仅保留一份 last_rewritten）。"""
  collection = get_results_collection()
  doc = collection.find_one({"task_id": task_id, "user_id": user_id})
  if not doc:
    return False
  rewritten = doc.get("last_rewritten_paragraphs")
  if not rewritten:
    return False
  collection.update_one(
    {"task_id": task_id, "user_id": user_id},
    {
      "$set": {
        "paragraphs": rewritten,
        "total_tokens": int(doc.get("last_rewritten_total_tokens", 0)),
        "total_paragraphs": int(doc.get("last_rewritten_total_paragraphs", len(rewritten))),
        "rewrite_view": "rewrite",
        "updated_at": datetime.now(timezone.utc),
      }
    },
  )
  logger.info("Switched to rewritten view for task_id=%s user_id=%s", task_id, user_id)
  return True

