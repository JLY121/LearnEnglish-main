from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.logging import configure_logging, get_logger
configure_logging()
logger = get_logger(__name__)

app = FastAPI(title=settings.app_name)

# 配置 CORS中间件
app.add_middleware(
  CORSMiddleware,
  allow_origins=settings.cors_origin_list, # 允许的域名列表
  allow_origin_regex=settings.cors_allow_origin_regex, # 允许的域名正则表达式
  allow_credentials=True,
  allow_methods=["*"],
  allow_headers=["*"],
)
logger.info("CORS configured with origins=%s", settings.cors_origin_list)


@app.get("/healthz", tags=["health"])
def health_check():
  logger.info("Health check requested")
  return {"status": "ok"}


app.include_router(api_router, prefix=settings.api_v1_prefix)

