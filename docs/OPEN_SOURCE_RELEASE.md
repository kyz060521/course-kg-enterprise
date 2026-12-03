# 开源发布检查

本文件记录公开仓库发布前的通用检查项，不包含维护者本地路径、私有语料内容或内部提交信息。

## 1. 发布前必须确认

- [ ] 代码权属：是否使用了学校经费、设备、实验室资源、课题任务或导师资源；
- [ ] 如属于学校/单位职务成果，是否已取得公开开源所需审批；
- [ ] 课程语料是否取得作者或学校授权；
- [ ] 如要申请专利，是否已在公开前提交专利申请；
- [ ] 许可证是否符合你的目标（作品集展示、防止闭源商用、保留商业化权利）。

## 2. 仓库内容边界

公开仓库只包含：

- 源代码、配置模板和工程文档；
- `corpus/sample_courses_data.json` 合成演示语料；
- 不含真实课程 PDF/讲义、真实语料、课程作者或学生个人信息。

以下内容不得提交：

- `.env`、`.env.production`、`.storage/`、数据库导出；
- 课程 PDF/讲义、`corpus/all_courses_data.json` 及其分块/实体/关系数据；
- 教师姓名、邮箱、学号、学校内部资料；
- 构建产物、依赖目录和本地绝对路径。

## 3. 密钥检查

- `LLM_API_KEY` 默认为空，运行时由环境变量注入；
- `server/.env.example` 和 `server/.env.production.example` 只包含占位符；
- 推送前应运行密钥扫描（gitleaks、trufflehog 或等价工具）；
- 如曾提交过真实密钥，应先轮换密钥、撤销会话，再清理 Git 历史；
- 发布后启用 GitHub Secret Scanning 与 Push Protection。

## 4. AI 辅助开发说明

本项目在开发过程中使用了 AI 辅助生成代码、文档和测试。维护者应：

- 复核生成内容的正确性、安全性和许可证；
- 不把 AI 生成的第三方课程内容当作自有语料提交；
- 在 README 或贡献指南中说明 AI 辅助范围；
- 要求后续贡献者在 PR 中披露 AI 工具使用情况。

## 5. 发布步骤

- [ ] 确认权属与语料授权；
- [ ] 运行后端 `npm test`、`npm run lint`；
- [ ] 运行前端 `npm run build`；
- [ ] 确认 `git ls-files` 不含 `.env`、`.storage`、真实语料和构建产物；
- [ ] 运行密钥与个人信息扫描；
- [ ] 生成干净压缩包，不复用含私有语料的旧交付包；
- [ ] 使用干净历史推送，不要推送含私有语料的分支；
- [ ] 发布后启用 GitHub Private Vulnerability Reporting、Secret Scanning 和 Push Protection。

## 6. 公开仓库运行方式

公开仓库没有私有语料时，种子脚本自动回退到 `corpus/sample_courses_data.json`：

```bash
cd server
npm run seed
```

本地私有语料可以放在 `corpus/all_courses_data.json`，该文件会被 `.gitignore` 忽略，不会进入提交。

## 7. 安全

漏洞报告方式见 [`SECURITY.md`](../SECURITY.md)，生产部署基线见 [`docs/SECURITY.md`](SECURITY.md)。
