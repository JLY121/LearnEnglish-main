from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.logging import get_logger


logger = get_logger(__name__)
engine = create_engine(
  settings.database_url,
  pool_pre_ping=True,
)

SessionLocal = sessionmaker(
  autocommit=False,
  autoflush=False,
  bind=engine,
  class_=Session,
)


def get_db():
  db = SessionLocal()
  logger.debug("Database session opened")
  try:
    yield db
  finally:
    db.close()
    logger.debug("Database session closed")

