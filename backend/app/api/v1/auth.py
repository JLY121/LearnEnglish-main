from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.logging import get_logger
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserResponse
from app.services.security import create_access_token, get_password_hash, verify_password


router = APIRouter(prefix="/auth", tags=["auth"])
logger = get_logger(__name__)


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
  logger.info("Register attempt: username=%s email=%s", payload.username, payload.email)
  exists_stmt = select(User).where(or_(User.email == payload.email, User.username == payload.username))
  existing_user = db.scalar(exists_stmt)
  if existing_user:
    logger.warning("Register rejected due to duplicate: username=%s email=%s", payload.username, payload.email)
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="用户名或邮箱已存在")

  user = User(
    username=payload.username,
    email=payload.email,
    hashed_password="",
  )
  try:
    user.hashed_password = get_password_hash(payload.password)
  except ValueError as exc:
    logger.warning("Register rejected due to password policy: email=%s", payload.email)
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

  db.add(user)
  db.commit()
  db.refresh(user)
  logger.info("Register success: user_id=%s email=%s", user.id, user.email)
  return user


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
  logger.info("Login attempt: email=%s", payload.email)
  user_stmt = select(User).where(User.email == payload.email)
  user = db.scalar(user_stmt)
  if not user or not verify_password(payload.password, user.hashed_password):
    logger.warning("Login failed: email=%s", payload.email)
    raise HTTPException(
      status_code=status.HTTP_401_UNAUTHORIZED,
      detail="邮箱或密码错误",
      headers={"WWW-Authenticate": "Bearer"},
    )

  access_token = create_access_token(subject=str(user.id))
  logger.info("Login success: user_id=%s email=%s", user.id, user.email)
  return TokenResponse(access_token=access_token)

