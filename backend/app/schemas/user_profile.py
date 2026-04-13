from pydantic import AliasChoices, BaseModel, Field, field_validator, model_validator


class UserLearningProfileView(BaseModel):
  """GET 返回：允许尚未填写任何内容。"""

  education: str = ""
  english_background: str = ""
  english_ability_description: str | None = None
  learning_goals: str | None = None
  reading_preferences: list[str] = Field(default_factory=list)


class UserLearningProfilePayload(BaseModel):
  """用户学习档案：与评估表单一致，可独立于评估快照编辑。"""

  education: str = Field(min_length=1, max_length=120)
  english_background: str = Field(min_length=1, max_length=200)
  english_ability_description: str | None = Field(default=None, max_length=4000)
  learning_goals: str | None = Field(
    default=None,
    max_length=4000,
    validation_alias=AliasChoices("learning_goals", "target_exam"),
  )
  reading_preferences: list[str] = Field(default_factory=list, max_length=8)

  @field_validator("english_ability_description", "learning_goals", mode="before")
  @classmethod
  def empty_str_to_none(cls, value: object) -> object:
    if isinstance(value, str) and not value.strip():
      return None
    return value

  @model_validator(mode="before")
  @classmethod
  def legacy_target_exam(cls, data: object) -> object:
    if isinstance(data, dict) and "learning_goals" not in data and data.get("target_exam") is not None:
      return {**data, "learning_goals": data.get("target_exam")}
    return data
