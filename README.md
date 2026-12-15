# 课程知识图谱与智能问答系统 · 企业版

面向《人工智能基础》课程的课程知识图谱构建、人工审核与可溯源智能问答平台。项目由原单体 `index.html + proxy.js` 原型重构而来，采用 **PostgreSQL 事实源 + Neo4j 图谱投影** 的双存储架构，提供 API、管理台、导入流水线、测试、容器化部署与工程文档。

> **一句话**：把课程 PDF 变成可审核的知识图谱，再让它回答学生的问题——每个答案都能点回原讲义页码。
>
> | 想确认什么 | 从哪看 |
> |---|---|
> | 代码是不是能跑 | `cd server && npm test` → 29 项单元/API 测试；`docker compose up -d --wait postgres neo4j` 一键起依赖 |
> | 接口是不是设计过 | [Swagger UI](/api/docs) 在线调试，[`contracts/openapi.json`](contracts/openapi.json) 由 Zod 生成，37 条路由 |
> | 审核闭环是不是真闭环 | 语料 → 分块 → Provider 抽取 → 人工审核 → Neo4j 投影，链路见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
> | 答案凭什么是可溯源的 | BM25 召回 + 图谱实体加权，引用落到**页码级**，追问链路见 [docs/RUNBOOK.md](docs/RUNBOOK.md) |
> | 边界有没有自己说清 | 文末「已知边界」四条，含 BM25 单进程内存、未接 SSO |

> **开源与数据说明**：本仓库只包含代码、文档和合成演示语料。真实课程 PDF/讲义、`corpus/all_courses_data.json`、由其产生的分块/实体/关系数据，以及教师姓名、邮箱等个人信息，均不随公开仓库发布。详见 [`NOTICE`](NOTICE) 与 [`corpus/README.md`](corpus/README.md)。
>
> **AI 辅助开发说明**：本项目在开发过程中使用了 AI 辅助生成代码、文档和测试，相关内容由维护者复核后提交。详见 [`docs/OPEN_SOURCE_RELEASE.md`](docs/OPEN_SOURCE_RELEASE.md)。

## 核心能力

| 能力 | 说明 |
| --- | --- |
| 课程与语料管理 | 课程元数据、PDF 逐页分块、内容哈希去重、分块检索 |
| 知识抽取流水线 | 语料上传 → 解析分块 → Provider 抽取 → 人工审核 → Neo4j 投影 |
| 知识审核 | 实体与关系双 Tab、置信度、批量通过/拒绝、来源提及追溯 |
| 图谱探索 | vis-network 力导向图、类型/状态/课程筛选、邻居展开、PNG 导出 |
| 可溯源问答 | BM25 召回 + 图谱实体加权、页码级引用、QA 日志、毫秒级延迟指标 |
| 权限与审计 | JWT + Refresh Token、RBAC 三角色、请求 ID、审计日志与 CSV 导出 |
| 运维可观测 | `/health/live`、`/health/ready`、Prometheus `/metrics`、结构化日志 |
| 接口契约 | Zod → OpenAPI 自动生成，Swagger UI 在线调试 |

## 架构

```text
┌──────────────┐      HTTPS      ┌────────────────┐
│ Vue 3 管理台 │ ───────────────▶│ Nginx (web)    │
└──────────────┘                 └───────┬────────┘
                                          │ /api, /health
                                  ┌───────▼────────┐
                                  │ Express 5 API  │
                                  │ JWT / RBAC     │
                                  │ Zod / Pino     │
                                  └───┬────────┬───┘
                                      │        │
                    ┌─────────────────▼──┐  ┌──▼─────────────────┐
                    │ PostgreSQL 17      │  │ Neo4j 5            │
                    │ 事实源 / 任务队列  │  │ 图谱投影 / 全文索引 │
                    │ SKIP LOCKED        │  │ 约束 / 语义关系     │
                    └─────────┬──────────┘  └────────────────────┘
                              │ 轮询领取任务
                    ┌─────────▼──────────┐
                    │ Job Runner         │
                    │ 抽取 / 重建 / 重试 │
                    └─────────┬──────────┘
                              │
                    ┌─────────▼──────────┐
                    │ LLM Provider       │
                    │ ark / openai / mock│
                    └────────────────────┘
```

**为什么双存储**：PostgreSQL 承担强一致事务、审核状态、任务队列与审计；Neo4j 只负责图查询与可视化投影。图谱可随时由 PostgreSQL 全量重建，避免把业务事实锁在图数据库里。

**Redis 的定位**：只做加速层——检索结果缓存（TTL 60s，导入后按版本号整体失效）与多副本共享限流（`INCR` + `PEXPIRE`）。任务队列仍在 PostgreSQL，不用 Redis 队列；未配置 `REDIS_URL` 时缓存与限流自动降级，服务照常启动。

## 技术栈

- **API**：Node.js 22、Express 5、Knex、Zod、JWT、Pino、Prometheus
- **数据**：PostgreSQL 17、Neo4j 5.26、Redis 7（缓存 / 限流，可选）
- **Web**：Vue 3、TypeScript、Vite、Element Plus、Pinia、Vue Router、ECharts、vis-network
- **工程**：Docker Compose、多阶段镜像、GitHub Actions、Vitest、ESLint、OpenAPI

## 快速开始（本地开发）

### 1. 启动依赖

```bash
docker compose up -d --wait postgres neo4j redis
```

| 服务 | 地址 |
| --- | --- |
| PostgreSQL | `127.0.0.1:55432` |
| Neo4j Browser | `http://127.0.0.1:7474` |
| Neo4j Bolt | `bolt://127.0.0.1:7687` |
| Redis | `127.0.0.1:6379`（.env 里 `REDIS_URL=redis://127.0.0.1:6379/0`，留空则不启用） |

### 2. 启动 API

```bash
cd server
cp .env.example .env
npm ci
npm run migrate
npm run seed        # 可选：导入 15 章演示语料并生成审核数据
npm run dev
```

API：`http://127.0.0.1:3000`，Swagger：`http://127.0.0.1:3000/api/docs`。

### 3. 启动管理台

```bash
cd web
npm ci
npm run dev
```

访问 `http://localhost:5173`。Vite 已将 `/api` 与 `/health` 代理到 3000 端口。

### 演示账号

| 账号 | 密码 | 角色 |
| --- | --- | --- |
| `admin@course-kg.local` | `Admin@123456` | 超级管理员 |
| `editor@course-kg.local` | `Editor@123456` | 知识编辑 |
| `viewer@course-kg.local` | `Viewer@123456` | 只读成员 |

> 演示密码仅用于本地环境，生产部署必须替换 `server/.env` 中的 JWT 密钥与初始管理员密码。

## 一键容器部署

```bash
# 0. 准备 Compose 变量（数据库密码、端口、CORS）
cp .env.example .env

# 1. 准备生产覆盖配置
cp server/.env.production.example server/.env.production
# 修改 JWT 密钥、管理员密码、METRICS_TOKEN、COOKIE_SECURE 等

# 2. 构建并启动
docker compose up -d --build

# 3. 可选：容器内导入演示语料
docker compose exec server npm run seed
```

访问 `http://localhost:8080`。Compose 会自动执行数据库迁移，并在 PostgreSQL / Neo4j 健康后启动 API。

生产环境至少需要覆盖：

```bash
POSTGRES_PASSWORD=...
NEO4J_PASSWORD=...
CORS_ORIGINS=https://kg.example.com
COOKIE_SECURE=true
```

完整安全清单见 [`docs/SECURITY.md`](docs/SECURITY.md)。

## 目录结构

```text
.
├── compose.yaml                 # PostgreSQL / Neo4j / API / Web 编排
├── contracts/
│   └── openapi.json             # 由 Zod Schema 生成的接口契约
├── corpus/
│   ├── README.md                # 语料说明与格式
│   └── sample_courses_data.json # 合成演示语料（不含真实课程讲义）
├── server/
│   ├── src/
│   │   ├── config/              # 环境变量与启动校验
│   │   ├── core/                # 日志、错误、请求上下文
│   │   ├── middleware/          # 认证、RBAC、限流、审计
│   │   ├── migrations/          # Knex 迁移
│   │   ├── db/                  # PostgreSQL / Neo4j 连接
│   │   ├── repositories/        # 数据访问层
│   │   ├── domain/              # 抽取清洗、实体归一化
│   │   ├── providers/llm/       # ark / openai / mock
│   │   ├── services/            # 业务服务
│   │   ├── jobs/                # PG 任务队列与 Runner
│   │   ├── schemas/             # Zod 请求/响应契约
│   │   └── routes/              # REST 路由
│   ├── scripts/                 # migrate / seed / rebuild / openapi
│   └── tests/                   # 单元与 API 测试
├── web/
│   ├── src/
│   │   ├── api/                 # HTTP 客户端与领域 API
│   │   ├── stores/              # Pinia 会话状态
│   │   ├── router/              # 路由与角色守卫
│   │   ├── layouts/             # 企业控制台布局
│   │   ├── components/          # 通用组件
│   │   └── views/               # 九个业务页面
│   ├── nginx.conf               # 静态资源与 API 反向代理
│   └── Dockerfile               # 多阶段构建
├── docs/                        # 架构、安全、运行手册、ADR、验收
└── .github/workflows/ci.yml     # lint / test / build / 镜像构建
```

## 常用命令

| 位置 | 命令 | 用途 |
| --- | --- | --- |
| `server` | `npm test` | 29 个单元/API 测试 |
| `server` | `npm run lint` | ESLint |
| `server` | `npm run openapi` | 导出 `contracts/openapi.json` |
| `server` | `npm run graph:rebuild` | 由 PostgreSQL 全量重建 Neo4j 投影 |
| `server` | `npm run seed` | 导入演示语料与演示账号 |
| `web` | `npm run build` | 类型检查 + 生产构建 |

## 接口与可观测性

| 入口 | 说明 |
| --- | --- |
| `/api/docs` | Swagger UI |
| `/api/openapi.json` | OpenAPI 3.1 契约（37 条路由） |
| `/health/live` | 进程存活 |
| `/health/ready` | PostgreSQL / Neo4j 就绪检查 |
| `/metrics` | Prometheus 指标，需 `Authorization: Bearer <METRICS_TOKEN>` |

## 文档

- [架构设计](docs/ARCHITECTURE.md)
- [安全基线](docs/SECURITY.md)
- [运行手册](docs/RUNBOOK.md)
- [验收记录](docs/ACCEPTANCE.md)
- [开源发布检查](docs/OPEN_SOURCE_RELEASE.md)
- [ADR-0001 双存储与平行重构](docs/adr/0001-dual-store-and-parallel-refactor.md)

## 已知边界

- 演示默认 `LLM_PROVIDER=mock`，使用离线启发式抽取；接入真实模型需配置 Ark/OpenAI 兼容端点。
- BM25 索引驻留单进程内存，多副本部署需替换为独立检索服务或共享索引。
- 当前为单机 Compose 拓扑，生产高可用需外置 PostgreSQL/Neo4j、接入对象存储与集中日志。
- 未集成 SSO/OIDC；账号体系为本地 JWT + RBAC，可在此基础上扩展企业身份源。

## 许可证

源代码和文档采用 [Apache License 2.0](LICENSE) 授权。课程 PDF/讲义、真实语料及其衍生数据、个人信息不在该许可证范围内，且未包含在本仓库；详见 [`NOTICE`](NOTICE)。

《人工智能基础》课程名称仅用于说明项目背景，相关课程材料版权归其权利人所有。

## 安全

安全问题请按 [`SECURITY.md`](SECURITY.md) 私密报告，不要在公开 Issue 中披露可利用细节或个人信息。生产部署安全基线见 [`docs/SECURITY.md`](docs/SECURITY.md)。
