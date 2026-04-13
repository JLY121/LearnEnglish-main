from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.user_profile import UserProfileRecord
from app.schemas.user_profile import UserLearningProfilePayload, UserLearningProfileView


def upsert_user_learning_profile(db: Session, user_id: int, profile: UserLearningProfilePayload) -> None:
  statement = select(UserProfileRecord).where(UserProfileRecord.user_id == user_id)
  record = db.scalar(statement)
  prefs = list(profile.reading_preferences or [])
  if record is None:
    record = UserProfileRecord(
      user_id=user_id,
      education=profile.education,
      english_background=profile.english_background,
      english_ability_description=profile.english_ability_description,
      learning_goals=profile.learning_goals,
      reading_preferences=prefs,
    )
    db.add(record)
  else:
    record.education = profile.education
    record.english_background = profile.english_background
    record.english_ability_description = profile.english_ability_description
    record.learning_goals = profile.learning_goals
    record.reading_preferences = prefs
  db.commit()


def get_user_learning_profile(db: Session, user_id: int) -> UserLearningProfileView:
  statement = select(UserProfileRecord).where(UserProfileRecord.user_id == user_id)
  record = db.scalar(statement)
  if record is None:
    return UserLearningProfileView()
  return UserLearningProfileView(
    education=record.education,
    english_background=record.english_background,
    english_ability_description=record.english_ability_description,
    learning_goals=record.learning_goals,
    reading_preferences=list(record.reading_preferences or []),
  )
