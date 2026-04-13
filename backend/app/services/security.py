from datetime import UTC, datetime, timedelta

from jose import JWTError, jwt
from passlib.context import CryptContext

from app.core.config import settings
from app.core.logging import get_logger


logger = get_logger(__name__)
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def verify_password(plain_password: str, hashed_password: str) -> bool:
  try:
    return pwd_context.verify(plain_password, hashed_password)
  except (ValueError, TypeError) as exc:
    logger.warning("Password verify failed due to invalid input: %s", exc)
    return False


def get_password_hash(password: str) -> str:
  try:
    return pwd_context.hash(password)
  except ValueError as exc:
    logger.warning("Password hashing failed: %s", exc)
    raise ValueError("密码格式不符合安全要求") from exc


def create_access_token(subject: str, expires_delta: timedelta | None = None) -> str:
  expire = datetime.now(UTC) + (expires_delta or timedelta(minutes=settings.access_token_expire_minutes))
  payload = {"sub": subject, "exp": expire}
  return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)


def decode_token(token: str) -> dict:
  try:
    return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
  except JWTError as exc:
    logger.warning("Token decode failed: %s", exc)
    raise ValueError("Invalid token") from exc

