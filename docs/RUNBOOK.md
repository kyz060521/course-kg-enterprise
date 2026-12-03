# 运行手册

## 1. 部署拓扑

| 组件 | 容器 | 默认端口 | 说明 |
| --- | --- | --- | --- |
| Web | `course-kg-web` | 8080 → 80 | Nginx 静态资源 + `/api` 反向代理 |
| API | `course-kg-api` | 3000 | Express，启动自动迁移 |
| PostgreSQL | `course-kg-postgres` | 55432 → 5432 | 事实源、任务队列、审计 |
| Neo4j | `course-kg-neo4j` | 7474 / 7687 | 图谱投影 |

## 2. 首次部署

```bash
cd 课程知识图谱与智能问答系统-企业版
cp .env.example .env                       # Compose 变量：数据库密码、端口、CORS
cp server/.env.example server/.env
cp server/.env.production.example server/.env.production
# 修改 .env 与 .env.production 中的密钥、管理员密码、METRICS_TOKEN、CORS_ORIGINS
docker compose up -d --build
docker compose ps
```

健康检查：

```bash
curl -fsS http://localhost:3000/health/live
curl -fsS http://localhost:3000/health/ready
curl -fsS http://localhost:8080/healthz
```

首次登录后按需导入演示语料：

```bash
docker compose exec server npm run seed
```

## 3. 日常启动/停止

```bash
docker compose up -d              # 启动全部
docker compose up -d postgres neo4j  # 仅依赖
docker compose stop               # 停止但保留容器
docker compose down               # 删除容器，保留数据卷
docker compose logs -f server     # API 日志
docker compose logs -f web        # Nginx 日志
```

**不要**随意执行 `docker compose down -v`，会删除 PostgreSQL / Neo4j 数据卷。

## 4. 发布流程

1. 合并前：CI 必须通过 `server`（lint/test/openapi drift）与 `web`（build）。
2. 构建镜像：`docker compose build --pull`。
3. 低峰发布：`docker compose up -d --build`；API 启动会执行 `npm run migrate`。
4. 验证 `/health/ready` 与关键页面登录。
5. 回滚：切回上一版镜像 tag 或 git commit 后重建；数据库迁移均为向前兼容的新增表/列时可直接回滚代码。

## 5. 数据备份与恢复

### PostgreSQL（必须）

```bash
docker compose exec -T postgres pg_dump -U course_kg -d course_kg -Fc > backup_$(date +%F).dump
```

恢复：

```bash
docker compose exec -T postgres pg_restore -U course_kg -d course_kg --clean --if-exists < backup.dump
```

### Neo4j（可选）

PostgreSQL 是事实源，Neo4j 可重建：

```bash
docker compose exec server npm run graph:rebuild
```

重建后核对：

```bash
curl -s http://localhost:3000/api/v1/graph/stats -H "Authorization: Bearer <token>"
```

期望 PostgreSQL 实体/关系与 Neo4j 投影计数一致。

## 6. 任务队列运维

查看任务：

```bash
docker compose exec postgres psql -U course_kg -d course_kg \
  -c "select id,type,status,progress,attempts,error,created_at from import_jobs order by created_at desc limit 20;"
```

- `queued` 长时间不消费：检查 API 日志中 job-runner 是否启动、`JOB_POLL_INTERVAL_MS` 是否过大。
- `failed`：前端“重试”或重新投递；修复根因后再重试，避免重复消耗模型额度。
- 卡在 `running` 且进程已重启：确认无其他副本持有后可人工改回 `queued`，再观察。

## 7. 常见故障

| 现象 | 排查 | 处理 |
| --- | --- | --- |
| `/health/ready` 503 | `docker compose ps`、`logs postgres`、`logs neo4j` | 等待依赖健康；检查密码/端口 |
| 登录 401 循环 | 浏览器 Cookie、`COOKIE_SECURE`、CORS | 本地用 `COOKIE_SECURE=false`；生产全站 HTTPS |
| 上传 413 | Nginx `client_max_body_size`、`MAX_UPLOAD_MB` | 两处阈值保持一致 |
| 图页面空白 | 浏览器控制台、节点/边计数 | 确认数据非空；物理模拟稳定后自动冻结并居中 |
| Neo4j 约束冲突 | API 日志 `already exists with label` | 执行 `graph:rebuild`；检查 Cypher 是否先 MATCH 再 MERGE |
| 问答无引用 | `qa_logs`、BM25 索引构建日志 | 确认语料已导入且 `chunks` 非空；重建索引重启 API |
| 审计缺失 | 路由是否挂审计中间件 | 关键写操作必须显式记录 action/resource |

## 8. 扩容与高可用

当前为单机拓扑。生产扩展建议：

- API 无状态，可水平扩容；任务队列用 `SKIP LOCKED` 天然支持多副本。
- BM25 索引是进程内内存，扩容后各副本独立；需改为共享检索服务（OpenSearch/Elasticsearch）或按课程分片。
- PostgreSQL 使用托管实例 + 只读副本；Neo4j 使用因果集群或 Aura。
- 上传文件从本地卷迁移到对象存储（S3/OSS），API 只保存对象键。
- 入口接负载均衡与 WAF；`/metrics` 仅内网暴露。

## 9. 监控建议

| 指标 | 来源 | 告警建议 |
| --- | --- | --- |
| API 5xx 比例 | `/metrics` | 5 分钟 > 1% |
| P95 延迟 | `/metrics` | > 1s |
| 队列积压 | `import_jobs` / metrics | queued > 20 或最老任务 > 10 分钟 |
| 依赖健康 | `/health/ready` | 连续 3 次失败 |
| 磁盘 | 宿主机 | 使用率 > 80% |
| 图谱资产对账 | `/api/v1/graph/stats` | PG 与 Neo4j 计数不一致 |

## 10. 演示环境重置

```bash
# 清空知识层，保留账号与课程
docker compose exec postgres psql -U course_kg -d course_kg -c "
truncate chunk_entity_links, relations, entities restart identity cascade;
update chunks set extracted_at = null, extraction_provider = null;"

docker compose exec server npm run graph:rebuild
docker compose exec server npm run seed
```
