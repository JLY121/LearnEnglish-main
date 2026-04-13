import json
import re
from urllib import parse, request


IRREGULAR_WORDS = {
  "am": "be",
  "is": "be",
  "are": "be",
  "was": "be",
  "were": "be",
  "been": "be",
  "has": "have",
  "had": "have",
  "does": "do",
  "did": "do",
  "gone": "go",
  "went": "go",
  "better": "good",
  "best": "good",
}


def get_word_lemma(word: str) -> str:
  cleaned = re.sub(r"[^A-Za-z']", "", word).lower().strip("'")
  if not cleaned:
    return word.strip() or word
  if cleaned in IRREGULAR_WORDS:
    return IRREGULAR_WORDS[cleaned]
  if cleaned.endswith("ies") and len(cleaned) > 3:
    return f"{cleaned[:-3]}y"
  if cleaned.endswith("ing") and len(cleaned) > 5:
    base = cleaned[:-3]
    if len(base) >= 2 and base[-1] == base[-2]:
      return base[:-1]
    return base
  if cleaned.endswith("ed") and len(cleaned) > 4:
    base = cleaned[:-2]
    if len(base) >= 2 and base[-1] == base[-2]:
      return base[:-1]
    return base
  if cleaned.endswith("es") and len(cleaned) > 3:
    return cleaned[:-2]
  if cleaned.endswith("s") and len(cleaned) > 3:
    return cleaned[:-1]
  return cleaned


def _translate_via_mymemory(text: str, source_lang: str = "en", target_lang: str = "zh-CN") -> str:
  query = parse.quote(text)
  url = f"https://api.mymemory.translated.net/get?q={query}&langpair={source_lang}|{target_lang}"
  with request.urlopen(url, timeout=5) as response:  # noqa: S310
    payload = json.loads(response.read().decode("utf-8"))
  translated = payload.get("responseData", {}).get("translatedText", "")
  if isinstance(translated, str):
    return translated.strip()
  return ""


def translate_text_to_zh(text: str) -> str:
  normalized = " ".join(text.split()).strip()
  if not normalized:
    return ""
  try:
    return _translate_via_mymemory(normalized)
  except Exception:  # noqa: BLE001
    return ""
