from fastapi import APIRouter, Depends

from app.core.logging import get_logger
from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import UserResponse
from app.schemas.user_profile import UserLearningProfilePayload, UserLearningProfileView
from app.services.user_profile_service import get_user_learning_profile, upsert_user_learning_profile
from sqlalchemy.orm import Session


router = APIRouter(prefix="/users", tags=["users"])
logger = get_logger(__name__)


@router.get("/me", response_model=UserResponse)
def read_current_user(current_user: User = Depends(get_current_user)):
  logger.info("Current user profile requested: user_id=%s", current_user.id)
  return current_user


@router.get("/me/profile", response_model=UserLearningProfileView, status_code=200)
def read_user_learning_profile(
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  return get_user_learning_profile(db, current_user.id)


@router.put("/me/profile", response_model=UserLearningProfileView, status_code=200)
def update_user_learning_profile(
  payload: UserLearningProfilePayload,
  current_user: User = Depends(get_current_user),
  db: Session = Depends(get_db),
):
  upsert_user_learning_profile(db, current_user.id, payload)
  return get_user_learning_profile(db, current_user.id)

