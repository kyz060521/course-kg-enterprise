# 安全基线

## 1. 威胁模型

| 资产 | 威胁 | 缓解 |
| --- | --- | --- |
| 课程语料与问答内容 | 未授权读取 | JWT + RBAC；viewer 只读；API 默认拒绝 |
| 账号凭据 | 暴力破解、撞库 | bcrypt(12)、登录限流、统一失败文案 |
| 刷新令牌 | XSS 窃取、重放 | httpOnly Cookie、服务端哈希、家族轮换撤销 |
| 上传文件 | 恶意文件、超大文件 | 大小上限、扩展名白名单、解析器隔离、存储目录不在 Web 根 |
| 管理操作 | 越权、不可追溯 | 路由级 RBAC、审计日志、request_id |
| 图谱数据 | 未审核内容污染 | pending/approved/rejected 状态机；Neo4j 只投影 approved |

## 2. 认证

- Access Token：JWT，默认 15 分钟，仅存前端内存。
- Refresh Token：随机令牌，数据库只存哈希；Cookie 为 `httpOnly`、`SameSite=Lax`，生产 `Secure=true`。
- 刷新采用家族（family）机制：检测到已撤销令牌再次使用时，撤销整个家族，强制重新登录。
- 登录失败统一返回“邮箱或密码错误”，不泄露账号是否存在。
- 登录接口独立限流（默认 10 次/分钟/IP）。

### CSRF 说明

刷新与登出依赖 Cookie，使用 `SameSite=Lax` 阻断跨站 POST。当前未额外实现 CSRF Token；若部署在需要跨站 Cookie 的场景，必须补充双提交 Cookie 或 Origin 校验，不能直接改为 `SameSite=None`。

## 3. 授权矩阵

| 能力 | admin | editor | viewer |
| --- | --- | --- | --- |
| 驾驶舱 / 图谱 / 问答 | ✅ | ✅ | ✅ |
| 课程查看 | ✅ | ✅ | ✅ |
| 课程增删改 | ✅ | ✅ | ❌ |
| 语料导入 / 抽取 | ✅ | ✅ | ❌ |
| 实体 / 关系审核 | ✅ | ✅ | ❌ |
| 审计日志 | ✅ | ❌ | ❌ |
| 用户管理 | ✅ | ❌ | ❌ |
| 图谱重建 | ✅ | ❌ | ❌ |

后端在路由层校验，前端 `meta.roles` 仅做体验层隐藏；**不以隐藏按钮作为安全边界**。

## 4. 输入与输出

- 所有请求体/查询参数经 Zod 校验，未知字段被剥离。
- 错误统一 RFC 7807 Problem+JSON，生产环境不返回堆栈。
- 响应头由 Helmet 设置：`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 等；Nginx 再叠加一层。
- CORS 白名单由 `CORS_ORIGINS` 控制，禁止 `*` 与凭据共存。
- 上传限制：`MAX_UPLOAD_MB`（默认 20MB），只接受 `.json` / `.txt` / `.md`；原 JSON 结构在服务端解析，不执行上传内容。
- 审计日志与 QA 日志不记录密码、令牌、Cookie；Pino 对敏感字段脱敏。

## 5. 密钥管理

生产必须替换：

```bash
JWT_ACCESS_SECRET=<至少 32 字符随机值>
JWT_REFRESH_SECRET=<至少 32 字符随机值>
BOOTSTRAP_ADMIN_PASSWORD=<强密码>
POSTGRES_PASSWORD=<强密码>
NEO4J_PASSWORD=<强密码>
METRICS_TOKEN=<随机 Bearer Token>
COOKIE_SECURE=true
```

- `.env` 已加入 `.gitignore`，不得提交仓库或写入镜像。
- 推荐由 Docker Secret、KMS 或编排平台注入环境变量。
- 密钥轮换后需重启 API；旧 refresh token 会因签名不匹配失效，用户重新登录。

## 6. 依赖与镜像

- CI 执行 `npm ci` 锁定依赖，不使用浮动版本。
- 镜像使用多阶段构建，运行阶段不含 devDependencies 与源码构建缓存。
- API 容器以非 root 用户 `app` 运行。
- 基础镜像固定 `node:22-alpine`、`nginx:1.27-alpine`、`postgres:17-alpine`、`neo4j:5.26-community`。
- 建议开启 Dependabot/ Renovate 与 `npm audit` 定期扫描；高危漏洞修复后再发布。

## 7. 生产检查清单

- [ ] 所有默认密码/密钥已替换
- [ ] `COOKIE_SECURE=true`，全站 HTTPS
- [ ] `CORS_ORIGINS` 仅包含真实前端域名
- [ ] PostgreSQL / Neo4j 不暴露公网端口
- [ ] `/metrics` 仅内网可访问或经网关鉴权
- [ ] 上传目录挂载独立卷，禁止执行权限
- [ ] 备份 PostgreSQL；Neo4j 可由 PG 重建
- [ ] 日志接入集中采集，保留 ≥ 180 天
- [ ] 审计日志只读权限，禁止业务账号删改
- [ ] 定期演练 `graph:rebuild` 与恢复流程

## 8. 事件响应

1. 通过审计日志定位 `request_id`、操作者、来源 IP。
2. 立即轮换 JWT 密钥并重启 API，使全部会话失效。
3. 撤销 refresh token 家族；必要时停用账号。
4. 保存容器日志、数据库审计记录与镜像摘要。
5. 修复后从 PostgreSQL 重建 Neo4j 投影，核对资产计数。
6. 复盘并补充检测规则；涉及凭据泄露时同步通知相关方。
