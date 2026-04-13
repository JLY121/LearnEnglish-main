# Learn English

## 项目简介

本项目是一套面向英语学习的 Web 应用：前端基于 **React + Vite + TypeScript**，后端基于 **FastAPI**，通过 **MySQL** 存储业务数据，**MongoDB** 承载文档相关数据，**MinIO** 存放原始学习材料，**Redis** 作为缓存与异步任务消息中间件，**Celery** 处理耗时任务（如文档处理），并集成大语言模型（GLM / Kimi 等，可配置）提供问答、内容生成与评估等能力。

整体流程上，用户可注册登录、维护个人资料，创建与管理学习内容、使用文档与学习助手相关能力，并进行英语水平相关的评估配置与估算。

---

## 使用 Docker 启动（推荐）

### 环境要求

- 已安装 [Docker](https://docs.docker.com/get-docker/) 与 [Docker Compose](https://docs.docker.com/compose/)。

### 首次构建并启动

在项目根目录 `LearnEnglish-main` 下执行：

```bash
cd LearnEnglish-main
docker compose up -d --build
```

### 日常启动（镜像已构建）

```bash
docker compose up -d
```

### 查看日志

```bash
docker compose logs -f
```

仅查看某一服务（示例：后端）：

```bash
docker compose logs -f backend
```


停止并删除数据卷（**会清空 MySQL / MinIO / Mongo / Redis 等持久化数据**，慎用）：

```bash
docker compose down -v
```

### 启动后访问地址

| 说明 | 地址 |
|------|------|
| 前端（开发服务器） | http://localhost:5173 |
| 后端 API | http://localhost:8000 |
| API 文档（Swagger） | http://localhost:8000/docs |
| MySQL（宿主机端口） | `localhost:3307`（容器内为 3306） |
| MinIO API | http://localhost:9000 |
| MinIO 控制台 | http://localhost:9001 |
| MongoDB | `localhost:27017` |
| Redis | `localhost:6379` |

### 配置说明（大模型与密钥）

依赖 AI 的能力（问答、文档处理等）需要在 **`backend/.env`** 中配置对应 API Key 等变量。可复制 `backend/.env.example` 为 `backend/.env` 后按需填写；后端容器挂载了 `./backend`，修改本地 `.env` 后通常需重启相关服务，例如：

```bash
docker compose restart backend celery_worker
```

生产环境请将 `docker-compose.yml` 中的 `SECRET_KEY`、`数据库密码` 等替换为强随机值，勿使用示例默认值。

---

## 前端页面展示


**应用首页界面**

<img src="images/欢迎页.png" width="50%" />


**智能对话学习助手**

<img src="images\智能对话助手.png" width="50%" />

**英语能力评估**

<img src="images\英语能力评估.png" width="50%" />
<img src="images\英语能力评估结果.png" width="50%" />

**学习页面**

<img src="images\学习内容管理界面.png" width="50%" />
<img src="images\学习页面.png" width="50%" />

**文档改写**

<img src="images\文档改写.png" width="50%" />
<img src="images\文档改写结果+划词翻译.png" width="50%" />
