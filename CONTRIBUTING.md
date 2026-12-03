# Contributing

感谢你考虑为本项目贡献代码。提交前请确认以下事项。

## 提交前

1. 从 `main` 或公开发布分支创建功能分支。
2. 运行 `cd server && npm test && npm run lint`。
3. 运行 `cd web && npm run build`。
4. 不要在提交中夹带 `.env`、密钥、数据库导出、课程 PDF/讲义、`corpus/all_courses_data.json` 或个人信息。
5. 新增依赖时，确认其许可证与 Apache License 2.0 兼容，并在 PR 中说明用途。

## AI 辅助贡献

本项目允许使用 AI 工具辅助编写代码、文档和测试，但贡献者必须：

- 在 PR 描述中说明使用了哪些 AI 工具、用于哪些部分；
- 自行复核生成内容的正确性、安全性和许可证；
- 不提交由 AI 生成的、侵犯第三方版权或包含个人信息的课程语料；
- 对最终提交内容承担责任。

## 代码风格

- 后端遵循现有 ESLint 配置，使用 ESM、Zod 校验和统一的错误处理；
- 前端使用 Vue 3 + TypeScript + Element Plus，保持现有页面结构；
- 数据库变更必须提供 Knex migration，并说明回滚方式；
- 安全相关变更请同时更新 `docs/SECURITY.md` 或 `SECURITY.md`。

## 报告问题

安全问题请按 [`SECURITY.md`](SECURITY.md) 私密报告；普通缺陷和功能建议可以提交 Issue。
