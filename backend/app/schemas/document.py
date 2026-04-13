from pydantic import BaseModel, Field


TASK_STATUS_PROCESSING = "上传/解析中"
TASK_STATUS_SUCCESS = "上传/解析成功！"
TASK_STATUS_FAILED = "上传/解析失败，请重试"


class DocumentTaskCreateResponse(BaseModel):
  task_id: int
  status: str
  learning_item_id: int


class DocumentTaskStatusResponse(BaseModel):
  task_id: int
  title: str
  status: str
  error_message: str | None = None


class DocumentToken(BaseModel):
  idx: int
  word: str


class DocumentWordRun(BaseModel):
  idx: int
  word: str
  clickable: bool = True
  trailing: str = " "


class DocumentParagraph(BaseModel):
  paragraph_idx: int
  runs: list[DocumentWordRun]


class DocumentResultPageResponse(BaseModel):
  task_id: int
  page: int
  page_size: int
  total_tokens: int = Field(ge=0)
  total_paragraphs: int = Field(ge=0)
  has_more: bool
  has_restorable_baseline: bool = False
  viewing_rewritten: bool = False
  has_rewritten_snapshot: bool = False
  tokens: list[DocumentToken] = Field(default_factory=list)
  paragraphs: list[DocumentParagraph] = Field(default_factory=list)


class TextLookupResponse(BaseModel):
  source_text: str
  mode: str
  lemma: str | None = None
  translation: str = ""

