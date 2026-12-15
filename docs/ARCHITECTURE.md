# 架构设计

## 1. 设计目标

1. **事实与投影分离**：审核状态、课程元数据、任务进度只写 PostgreSQL；Neo4j 是可重建的查询投影。
2. **导入可恢复**：任何一步失败都能重试，任务状态与错误原因可观测。
3. **接口可契约化**：请求/响应由 Zod 收敛，OpenAPI 由代码生成，前端共用类型语义。
4. **权限最小化**：admin / editor / viewer 三角色，路由级 RBAC，关键操作审计。
5. **离线可演示**：默认 mock Provider，无外部 API Key 也能跑通导入、抽取、审核、图谱、问答全链路。

## 2. 分层

```text
routes          HTTP 适配、鉴权、限流、审计埋点
schemas         Zod 请求/响应与 OpenAPI 注册
services        业务编排、事务边界、跨仓储协作
domain          纯函数领域逻辑（抽取清洗、实体归一化、BM25）
repositories    PostgreSQL / Neo4j 数据访问
db              连接池、健康检查
jobs            PostgreSQL 任务队列与轮询 Runner
providers/llm   ark / openai / mock 适配器
core            配置、日志、错误、请求上下文、OpenAPI
```

依赖方向严格单向：`routes → services → repositories → db`。`domain` 不依赖 Express 或数据库，便于单测。

## 3. 数据模型（PostgreSQL）

| 表 | 职责 | 关键约束 |
| --- | --- | --- |
| `users` | 账号、角色、状态 | email 唯一；role ∈ admin/editor/viewer |
| `refresh_tokens` | 刷新令牌家族 | token 哈希、family_id、撤销时间、轮换链 |
| `courses` | 课程元数据 | code 唯一；source_filename |
| `chunks` | 逐页/逐段语料 | (course_id, content_hash) 去重；`extracted_at` 标记已抽取 |
| `import_jobs` | 导入/抽取任务 | type、status、progress、error、payload |
| `entities` | 审核实体 | 归一化名称、类型、状态、置信度、course_ids |
| `relations` | 审核关系 | source/target 实体、语义类型、状态、置信度 |
| `chunk_entity_links` | 实体来源提及 | chunk_id + entity_id + weight |
| `qa_logs` | 问答记录 | 问题、答案、引用、命中实体、延迟、provider |
| `audit_logs` | 审计流水 | actor、action、resource、IP、request_id、metadata |

`chunks.extracted_at` 与 `extraction_provider` 的设计目的：没有抽取出实体的分块也不会被反复送回模型，避免 token 浪费和任务放大。

### 任务队列

任务队列不用 Redis，直接使用 PostgreSQL 行锁：

```sql
SELECT ... FROM import_jobs
WHERE status = 'queued'
ORDER BY created_at
FOR UPDATE SKIP LOCKED
LIMIT 1;
```

Runner 以固定间隔轮询，领取后置为 `running`，完成后写 `completed`，异常写 `failed` 并保留错误。多 API 副本可安全共享同一队列。

### 缓存与限流（Redis，可选）

Redis 在本系统中**只做加速层**，不承载业务事实：

| 用途 | Key 形态 | 说明 |
| --- | --- | --- |
| 检索结果缓存 | `kg:search:<版本号>:<courseId>:<topK>:<问题哈希>` | 默认 TTL 60s（`CACHE_SEARCH_TTL_SECONDS`），命中直接返回，响应带 `cached: true` |
| 缓存版本号 | `kg:ver:retrieval` | 语料导入/图谱重建时 `INCR`，一次失效所有实例的旧缓存 |
| 分布式限流 | `kg:rl:<限流器>:<key>` | `INCR` + `PEXPIRE`，多副本共享同一配额，避免"每台机器各限一次" |
| 健康探针 | — | `/health/ready` 的 `checks.redis` 只上报状态，不参与就绪判定 |

降级策略：未配置 `REDIS_URL`、连接失败或 Redis 命令报错时，缓存按未命中回源 PostgreSQL，限流退回 `express-rate-limit` 的进程内计数；启动流程不因 Redis 不可用而阻塞。

## 4. 导入与抽取流水线

```text
上传文件
  → 解析（原 JSON / {documents} / TXT / MD）
  → 分块（页码、标题、内容哈希）
  → PostgreSQL chunks
  → 投递 extract job
  → Runner 领取
  → Provider 抽取实体/关系
  → 归一化、去重、置信度过滤
  → entities / relations / chunk_entity_links（pending）
  → 人工审核 approved/rejected
  → Neo4j 投影同步
```

### 抽取清洗

- 章节标题去掉目录编号与后续条目，避免把整行目录吞进实体名。
- 同名实体按归一化名称去重，保留置信度更高的具体类型；同置信度优先非 `CONCEPT`。
- 关系类型走语义白名单，未知类型丢弃，避免图数据库出现“野生关系”。

### Provider 抽象

| Provider | 场景 |
| --- | --- |
| `mock` | 本地演示、CI；离线启发式，零外部依赖 |
| `ark` | 火山方舟 OpenAI 兼容接口 |
| `openai` | 任意 OpenAI 兼容端点 |

统一接口：`extract({ text, courseTitle, chapterHint }) → { entities, relations }`。超时、重试、错误映射在适配器内处理。

## 5. Neo4j 投影

节点：`Course`、`Document`、`Chunk`、`Concept`。  
关系白名单：`PART_OF`、`PREREQUISITE_OF`、`RELATED_TO`、`APPLIES_TO`、`USES`、`EVALUATED_BY`、`CONTRASTS_WITH`。

约束与索引：

- `Course(id)`、`Document(id)`、`Chunk(id)`、`Concept(id)` 唯一约束
- `Concept(name)` 全文索引，用于搜索与实体命中
- 投影只写入 `approved` 实体与关系

### 重建策略

`npm run graph:rebuild` 从 PostgreSQL 全量重放：

1. 清空/重建课程、文档、分块结构层
2. 写入 approved 实体为 `Concept`
3. 写入 approved 关系
4. 重建提及边与索引

图谱异常时以 PostgreSQL 为准重建，不反向修数据。

> 踩坑记录：Cypher 中 `MERGE (c:Course {id})-[HAS_DOCUMENT]->(d)` 在关系不存在时会顺带创建重复 Course，触发唯一约束。正确做法是先 `MATCH` Course，再分别 `MERGE` Document 与关系。

## 6. 问答链路

```text
question
  → BM25 召回 Top-K chunks（课程范围过滤）
  → 图谱实体识别（Concept 名称/别名匹配）
  → 实体加权：命中实体的来源分块加权
  → 组装上下文（chunk 文本 + 图谱事实）
  → Provider 生成答案（mock 为抽取式摘要）
  → 返回 citations / graphContext / matchedEntities / latencyMs
  → 写 qa_logs + audit_logs
```

引用包含 `documentFilename`、`pageNo`、`text`、`score`，前端右侧栏可逐条核对原文。图谱事实为 `实体 A -[关系]-> 实体 B` 的一跳事实，避免把整张图塞进上下文。

## 7. 认证与权限

- 登录成功签发短期 access token（默认 15 分钟）与长期 refresh token（默认 7 天）。
- access token 只保存在前端内存，不写 localStorage，降低 XSS 窃取面。
- refresh token 写入 `httpOnly + SameSite=Lax` Cookie，服务端存哈希并支持家族撤销与轮换检测。
- 前端收到 401 后自动 refresh 重试；刷新失败派发 `course-kg:unauthorized`，路由守卫跳转登录。
- RBAC 在路由层声明：`admin` 系统治理；`editor` 知识与导入；`viewer` 只读。

## 8. 前端

```text
views → api/* → http.ts（token 注入、401 refresh、错误归一）
                 ↓
              stores/auth.ts（bootstrap 恢复会话）
                 ↓
              router/index.ts（登录守卫 + meta.roles）
```

九个页面按业务域拆分，路由级懒加载。Dashboard 使用 ECharts 展示资产趋势与审核环图；Graph 使用 vis-network，节点采用 `box` 形状保证中文标签可读，稳定后冻结物理模拟，避免持续漂移。

## 9. 可观测性

- 每个请求带 `request_id`，贯穿日志、审计与错误响应。
- Pino 输出 JSON 日志，敏感字段（password/token/cookie）自动脱敏。
- `/metrics` 暴露 HTTP 时延、任务计数、图谱资产等 Prometheus 指标。
- `/health/live` 仅进程存活；`/health/ready` 检查 PostgreSQL 与 Neo4j，供容器编排使用。

## 10. 关键取舍

| 取舍 | 原因 |
| --- | --- |
| PostgreSQL 任务队列而非 Redis/BullMQ | 减少一个中间件；当前吞吐足够；事务内可同时写业务数据 |
| Redis 只做缓存与限流 | 命中即省一次 PG 查询；多副本配额一致；不把任务状态放进 Redis，避免两份事实源 |
| Neo4j 只做投影 | 图数据库不适合承载审核状态与事务；投影可重建 |
| mock Provider 作为默认 | CI 与演示可重复；真实模型通过配置切换 |
| BM25 而非向量检索 | 课程语料 314 分块，BM25 足够且零依赖；后续可替换检索接口 |
| 平行新目录重构 | 保留原项目可运行、可对照，降低迁移风险 |
