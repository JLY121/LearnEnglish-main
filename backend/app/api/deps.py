from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.logging import get_logger
from app.db.session import get_db
from app.models.user import User
from app.services.security import decode_token


oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")
logger = get_logger(__name__)


def get_current_user(
  token: str = Depends(oauth2_scheme),
  db: Session = Depends(get_db),
) -> User:
  credentials_exception = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Could not validate credentials",
    headers={"WWW-Authenticate": "Bearer"},
  )

  try:
    payload = decode_token(token)
    user_id = payload.get("sub")
    if user_id is None:
      logger.warning("Token payload missing sub")
      raise credentials_exception
  except ValueError as exc:
    logger.warning("Token validation failed")
    raise credentials_exception from exc

  user = db.get(User, int(user_id))
  if user is None:
    logger.warning("Token valid but user not found: user_id=%s", user_id)
    raise credentials_exception
  logger.info("Authenticated user_id=%s", user_id)
  return user

