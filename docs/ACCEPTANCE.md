# 验收记录

> 本记录使用维护者本地的私有课程语料完成，该语料不随公开仓库发布。公开仓库的 `corpus/sample_courses_data.json` 是合成演示数据，规模较小，运行结果会与本记录不同。

- 验收日期：2026-12-03
- 环境：Windows 11 / Node 22.23.2 / Docker Desktop
- 数据：私有课程语料（不随公开仓库发布），15 个文档，325 页，314 个去重分块

## 1. 自动化结果

| 检查项 | 命令 | 结果 |
| --- | --- | --- |
| 服务端测试 | `cd server && npm test` | 5 个测试文件，**29 passed** |
| 服务端静态检查 | `npm run lint` | 通过 |
| 契约导出 | `npm run openapi` | `contracts/openapi.json`，37 条路由 |
| 前端类型检查 + 构建 | `cd web && npm run build` | 通过，产物 `web/dist` |
| 数据库迁移 | `npm run migrate` | `202612030001_init.js` 成功 |
| 演示数据 | `npm run seed` | 314 分块、50 已通过实体、25 关系 |
| 图谱重建 | `npm run graph:rebuild` | 结构层 + 概念层重建成功 |
| API / Web 镜像 | `docker compose build server web` | 两个镜像构建成功 |
| 容器编排 | `docker compose up -d server web` | `course-kg-api`、`course-kg-web` 均为 healthy |
| 生产就绪 | `GET /health/ready`（容器 3001） | `{"ok":true,"checks":{"database":true,"neo4j":true}}` |
| Web 网关 | `GET http://localhost:8080/healthz` | `ok` |

## 2. 后端接口冒烟

| 用例 | 结果 |
| --- | --- |
| `GET /health/ready` | `ok`，PostgreSQL / Neo4j healthy |
| `POST /api/v1/auth/login`（admin） | 200，返回 access token + refresh Cookie |
| `GET /api/v1/graph/stats` | PG 实体 50、关系 25、提及约 340；Neo4j 50/1/314/25 |
| `POST /api/v1/qa/ask` | `status=ok`，5 条引用、8–9 个命中实体、约 75–85ms |
| 审计日志 | 登录、导入、抽取、问答均落库 |
| 未知路由 | 正确返回 404（不再被鉴权中间件误捕为 401） |

## 3. 演示数据资产

| 维度 | 数量 |
| --- | --- |
| 课程 | 1（人工智能基础 / `AI-BASICS`） |
| 文档 | 15（私有课程文档，不随仓库发布） |
| 分块 | 314 |
| 已通过实体 | 50 |
| 已通过关系 | 25 |
| Neo4j 概念 | 50 |
| 实体提及 | 约 340 |

实体类型分布：章节 14、概念 15、算法 6、任务 5、模型 4、方法 3、应用 2、技术 1。

## 4. 前端页面验收

| 页面 | 路由 | 验收内容 | 结果 |
| --- | --- | --- | --- |
| 登录 | `/login` | 分屏布局、预填管理员、登录跳转 | 通过 |
| 驾驶舱 | `/` | 4 列统计卡、双栏图表、最近任务、运行概况 | 通过 |
| 图谱探索 | `/graph` | 50 节点/25 关系、中文标签、类型图例、适应画布、导出 | 通过 |
| 课程管理 | `/courses` | 列表、搜索、详情抽屉、314 分块分页 | 通过 |
| 实体审核 | `/review` | 实体 50 / 关系 25 双 Tab、状态统计、批量操作 | 通过 |
| 导入中心 | `/imports` | 拖拽上传、课程表单、任务队列、历史任务 | 通过 |
| 智能问答 | `/qa` | 提问、回答、5 条引用、6 条图谱事实、命中实体 | 通过 |
| 审计日志 | `/audit` | 8 条记录、操作类型筛选、请求 ID、导出入口 | 通过 |
| 用户管理 | `/users` | 3 个账号、角色说明、状态、编辑入口 | 通过 |
| 系统运维 | `/system` | 健康检查、PG/Neo4j 资产对账、接口链接、重建入口 | 通过 |

### 图谱页修复记录

初次验收时画布空白，排查结论：

1. `physics.stabilization.fitMaxNodeCount` 不是 vis-network 合法参数，已移除。
2. `vis-data/standalone` 与 `vis-network/standalone` 混用存在实例兼容风险，改为使用同一包导出的数据接口并以普通数组 `setData`。
3. 节点使用 `dot` 形状时标签被圆形容器裁切，改为 `box` + `widthConstraint`，中文标签可读。
4. 物理布局初期缩放比例仅 0.19，标签被缩到不可见；稳定后冻结物理模拟并按包围盒居中到 0.8 缩放，标签清晰可读。
5. 「适应画布」改为按包围盒居中缩放，避免 `network.fit` 在物理模拟未冻结时不生效。

## 5. 未覆盖项

- 真实 Ark/OpenAI Provider 的线上抽取质量未验收（当前为 mock）。
- 多副本 API 与共享 BM25 索引未压测。
- 浏览器验收在窄视口（约 797px）下进行，表格出现横向滚动属预期响应式行为；1280px 以上布局正常。
