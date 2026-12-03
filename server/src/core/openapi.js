import { z } from 'zod';
import { extendZodWithOpenApi, OpenApiGeneratorV31, OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { config } from '../config/index.js';
import { loginBody, userCreateBody, userUpdateBody, userListQuery } from '../schemas/auth.js';
import { courseCreateBody, courseUpdateBody, courseListQuery, chunkListQuery } from '../schemas/course.js';
import {
  entityCreateBody,
  entityListQuery,
  entityUpdateBody,
  relationCreateBody,
  relationListQuery,
  reviewEntitiesBody,
  reviewRelationsBody,
} from '../schemas/knowledge.js';
import { graphQuery, graphSearchQuery, neighborsQuery } from '../schemas/graph.js';
import { qaAskBody, qaHistoryQuery } from '../schemas/qa.js';
import { corpusImportFields, extractionCreateBody, jobListQuery, auditListQuery } from '../schemas/imports.js';
import { idParams } from '../schemas/common.js';

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();
const prefix = config.apiPrefix;
const security = [{ bearerAuth: [] }];

const Problem = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    detail: z.string(),
    code: z.string(),
    instance: z.string(),
    requestId: z.string(),
    errors: z.array(z.object({ path: z.string(), message: z.string(), code: z.string().optional() })).optional(),
  })
  .openapi('Problem');

const PageMeta = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});

const User = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: z.enum(['admin', 'editor', 'viewer']),
  status: z.enum(['active', 'disabled']).optional(),
});

const LoginResponse = z.object({
  user: User,
  accessToken: z.string(),
  accessExpiresIn: z.number().int(),
});

const Course = z.object({
  id: z.string().uuid(),
  code: z.string(),
  title: z.string(),
  description: z.string().nullable().optional(),
  sourceFilename: z.string().nullable().optional(),
  chunkCount: z.number().int().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const Chunk = z.object({
  id: z.string().uuid(),
  courseId: z.string().uuid(),
  documentFilename: z.string(),
  pageNo: z.number().int(),
  seq: z.number().int(),
  text: z.string(),
  tokenCount: z.number().int(),
});

const Entity = z.object({
  id: z.string().uuid(),
  key: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string().nullable(),
  status: z.enum(['pending', 'approved', 'rejected']),
  confidence: z.number(),
  courseIds: z.array(z.string()),
  source: z.enum(['manual', 'llm', 'heuristic']),
});

const Relation = z.object({
  id: z.string().uuid(),
  sourceEntityId: z.string().uuid(),
  targetEntityId: z.string().uuid(),
  sourceName: z.string().optional(),
  targetName: z.string().optional(),
  type: z.string(),
  status: z.enum(['pending', 'approved', 'rejected']),
  confidence: z.number(),
  courseIds: z.array(z.string()),
});

const GraphNode = z.object({
  id: z.string().uuid(),
  key: z.string(),
  name: z.string(),
  type: z.string(),
  description: z.string(),
  status: z.enum(['pending', 'approved', 'rejected']),
  confidence: z.number(),
  courseIds: z.array(z.string()),
  score: z.number().optional(),
});

const GraphEdge = z.object({
  id: z.string().uuid(),
  source: z.string().uuid(),
  target: z.string().uuid(),
  type: z.string(),
  status: z.enum(['pending', 'approved', 'rejected']),
  confidence: z.number(),
});

const GraphData = z.object({ nodes: z.array(GraphNode), edges: z.array(GraphEdge) });

const Citation = z.object({
  index: z.number().int(),
  chunkId: z.string().uuid(),
  courseId: z.string().uuid(),
  courseTitle: z.string(),
  document: z.string(),
  page: z.number().int(),
  snippet: z.string(),
  score: z.number(),
});

const GraphFact = z.object({
  id: z.string().uuid(),
  type: z.string(),
  source: z.object({ id: z.string().uuid(), name: z.string(), type: z.string() }),
  target: z.object({ id: z.string().uuid(), name: z.string(), type: z.string() }),
});

const QaAnswer = z.object({
  question: z.string(),
  answer: z.string(),
  citations: z.array(Citation),
  graphContext: z.array(GraphFact),
  matchedEntities: z.array(Entity),
  status: z.enum(['ok', 'no_context']),
  latencyMs: z.number().int(),
  provider: z.string(),
});

const ImportJob = z.object({
  id: z.string().uuid(),
  type: z.enum(['corpus', 'extraction']),
  status: z.enum(['queued', 'running', 'succeeded', 'partial', 'failed']),
  courseId: z.string().uuid().nullable().optional(),
  total: z.number().int(),
  processed: z.number().int(),
  failed: z.number().int(),
  attempts: z.number().int(),
  payload: z.record(z.unknown()),
  error: z.string().nullable().optional(),
  createdAt: z.string(),
  startedAt: z.string().nullable().optional(),
  finishedAt: z.string().nullable().optional(),
});

const AuditLog = z.object({
  id: z.string().uuid(),
  actorId: z.string().uuid().nullable(),
  actorEmail: z.string().nullable(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string().nullable(),
  requestId: z.string().nullable(),
  ip: z.string().nullable(),
  metadata: z.record(z.unknown()),
  createdAt: z.string(),
});

const pageResponse = (item) =>
  z.object({
    items: z.array(item),
    pagination: PageMeta,
    counts: z.record(z.number()).optional(),
  });

function problemResponses(extra = {}) {
  return {
    400: { description: '参数校验失败', content: { 'application/problem+json': { schema: Problem } } },
    401: { description: '未认证', content: { 'application/problem+json': { schema: Problem } } },
    403: { description: '无权限', content: { 'application/problem+json': { schema: Problem } } },
    404: { description: '资源不存在', content: { 'application/problem+json': { schema: Problem } } },
    409: { description: '状态冲突', content: { 'application/problem+json': { schema: Problem } } },
    429: { description: '触发限流', content: { 'application/problem+json': { schema: Problem } } },
    500: { description: '服务内部错误', content: { 'application/problem+json': { schema: Problem } } },
    ...extra,
  };
}

function json(schema, description = 'OK') {
  return { description, content: { 'application/json': { schema } } };
}

function path(method, p, { summary, tags, request, responses, auth = true }) {
  registry.registerPath({
    method,
    path: `${prefix}${p}`,
    summary,
    tags,
    ...(auth ? { security } : {}),
    ...(request ? { request } : {}),
    responses: { ...problemResponses(), ...responses },
  });
}

registry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

path('post', '/auth/login', {
  summary: '账号密码登录，签发访问令牌并写入 httpOnly 刷新 Cookie',
  tags: ['认证'],
  auth: false,
  request: { body: { content: { 'application/json': { schema: loginBody } } } },
  responses: { 200: json(LoginResponse) },
});
path('post', '/auth/refresh', {
  summary: '使用刷新 Cookie 轮换令牌（重放检测）',
  tags: ['认证'],
  auth: false,
  responses: { 200: json(LoginResponse) },
});
path('post', '/auth/logout', {
  summary: '退出登录并回收刷新令牌',
  tags: ['认证'],
  responses: { 200: json(z.object({ success: z.boolean() })) },
});
path('get', '/auth/me', { summary: '当前登录用户', tags: ['认证'], responses: { 200: json(z.object({ user: User })) } });

path('get', '/courses', {
  summary: '课程列表',
  tags: ['课程'],
  request: { query: courseListQuery },
  responses: { 200: json(pageResponse(Course)) },
});
path('post', '/courses', {
  summary: '新建课程',
  tags: ['课程'],
  request: { body: { content: { 'application/json': { schema: courseCreateBody } } } },
  responses: { 201: json(Course, 'Created') },
});
path('get', '/courses/{id}', {
  summary: '课程详情',
  tags: ['课程'],
  request: { params: idParams },
  responses: { 200: json(Course) },
});
path('patch', '/courses/{id}', {
  summary: '更新课程',
  tags: ['课程'],
  request: { params: idParams, body: { content: { 'application/json': { schema: courseUpdateBody } } } },
  responses: { 200: json(Course) },
});
path('delete', '/courses/{id}', {
  summary: '删除空课程（管理员）',
  tags: ['课程'],
  request: { params: idParams },
  responses: { 200: json(z.object({ success: z.boolean() })) },
});
path('get', '/courses/{id}/chunks', {
  summary: '课程分块列表',
  tags: ['课程'],
  request: { params: idParams, query: chunkListQuery },
  responses: { 200: json(pageResponse(Chunk)) },
});
path('post', '/courses/{id}/extractions', {
  summary: '为课程创建图谱抽取任务',
  tags: ['知识抽取'],
  request: { params: idParams },
  responses: { 202: json(ImportJob, 'Accepted') },
});

path('get', '/entities', {
  summary: '实体列表（可按状态/类型/课程筛选）',
  tags: ['知识治理'],
  request: { query: entityListQuery },
  responses: { 200: json(pageResponse(Entity)) },
});
path('post', '/entities', {
  summary: '人工新增实体',
  tags: ['知识治理'],
  request: { body: { content: { 'application/json': { schema: entityCreateBody } } } },
  responses: { 201: json(Entity, 'Created') },
});
path('post', '/entities/review', {
  summary: '批量审核实体',
  tags: ['知识治理'],
  request: { body: { content: { 'application/json': { schema: reviewEntitiesBody } } } },
  responses: { 200: json(z.object({ updated: z.number().int(), status: z.string() })) },
});
path('get', '/entities/{id}', {
  summary: '实体详情、出处与关系',
  tags: ['知识治理'],
  request: { params: idParams },
  responses: {
    200: json(
      z.object({
        entity: Entity,
        mentions: z.array(
          z.object({ chunkId: z.string().uuid(), courseTitle: z.string(), pageNo: z.number().int(), text: z.string() }),
        ),
        relations: z.array(Relation),
      }),
    ),
  },
});
path('patch', '/entities/{id}', {
  summary: '更新实体（名称/类型/描述/审核状态）',
  tags: ['知识治理'],
  request: { params: idParams, body: { content: { 'application/json': { schema: entityUpdateBody } } } },
  responses: { 200: json(Entity) },
});
path('delete', '/entities/{id}', {
  summary: '删除实体（管理员）',
  tags: ['知识治理'],
  request: { params: idParams },
  responses: { 200: json(z.object({ success: z.boolean() })) },
});
path('get', '/relations', {
  summary: '关系列表',
  tags: ['知识治理'],
  request: { query: relationListQuery },
  responses: { 200: json(pageResponse(Relation)) },
});
path('post', '/relations', {
  summary: '人工新增关系',
  tags: ['知识治理'],
  request: { body: { content: { 'application/json': { schema: relationCreateBody } } } },
  responses: { 201: json(Relation, 'Created') },
});
path('post', '/relations/review', {
  summary: '批量审核关系',
  tags: ['知识治理'],
  request: { body: { content: { 'application/json': { schema: reviewRelationsBody } } } },
  responses: { 200: json(z.object({ updated: z.number().int(), status: z.string() })) },
});

path('get', '/graph', {
  summary: '图谱子图查询',
  tags: ['知识图谱'],
  request: { query: graphQuery },
  responses: { 200: json(GraphData) },
});
path('get', '/graph/search', {
  summary: '概念全文检索',
  tags: ['知识图谱'],
  request: { query: graphSearchQuery },
  responses: { 200: json(z.object({ items: z.array(GraphNode) })) },
});
path('get', '/graph/stats', {
  summary: '图谱统计（PG 事实源 + Neo4j 投影）',
  tags: ['知识图谱'],
  responses: {
    200: json(
      z.object({
        postgres: z.object({
          entities: z.record(z.number()),
          relations: z.record(z.number()),
          links: z.number().int(),
        }),
        neo4j: z
          .object({ concepts: z.number().int(), courses: z.number().int(), chunks: z.number().int(), relations: z.number().int() })
          .nullable(),
      }),
    ),
  },
});
path('get', '/graph/nodes/{id}/neighbors', {
  summary: '邻居子图',
  tags: ['知识图谱'],
  request: { params: idParams, query: neighborsQuery },
  responses: { 200: json(GraphData) },
});
path('post', '/graph/rebuild', {
  summary: '由 PostgreSQL 全量重建 Neo4j 投影（管理员）',
  tags: ['知识图谱'],
  responses: {
    200: json(z.object({ entities: z.number().int(), relations: z.number().int(), links: z.number().int() })),
  },
});

path('post', '/qa/ask', {
  summary: '课程问答（BM25 + 图谱增强 + 引用）',
  tags: ['问答'],
  request: { body: { content: { 'application/json': { schema: qaAskBody } } } },
  responses: { 200: json(QaAnswer) },
});
path('get', '/qa/history', {
  summary: '我的问答历史',
  tags: ['问答'],
  request: { query: qaHistoryQuery },
  responses: {
    200: json(
      pageResponse(
        z.object({
          id: z.string().uuid(),
          question: z.string(),
          answer: z.string().nullable(),
          citations: z.array(Citation),
          latencyMs: z.number().int(),
          status: z.string(),
          createdAt: z.string(),
        }),
      ),
    ),
  },
});

path('post', '/imports/corpus', {
  summary: '上传课程语料（JSON/TXT/MD），创建导入任务',
  tags: ['导入'],
  request: { body: { content: { 'multipart/form-data': { schema: corpusImportFields.extend({ file: z.any() }) } } } },
  responses: { 202: json(ImportJob, 'Accepted') },
});
path('post', '/imports/extractions', {
  summary: '创建全局或按课程的抽取任务',
  tags: ['导入'],
  request: { body: { content: { 'application/json': { schema: extractionCreateBody } } } },
  responses: { 202: json(ImportJob, 'Accepted') },
});
path('get', '/imports/jobs', {
  summary: '任务列表',
  tags: ['导入'],
  request: { query: jobListQuery },
  responses: { 200: json(pageResponse(ImportJob)) },
});
path('get', '/imports/jobs/{id}', {
  summary: '任务详情',
  tags: ['导入'],
  request: { params: idParams },
  responses: { 200: json(ImportJob) },
});
path('post', '/imports/jobs/{id}/retry', {
  summary: '重试已结束的任务',
  tags: ['导入'],
  request: { params: idParams },
  responses: { 200: json(ImportJob) },
});

path('get', '/admin/users', {
  summary: '用户列表（管理员）',
  tags: ['系统管理'],
  request: { query: userListQuery },
  responses: { 200: json(pageResponse(User)) },
});
path('post', '/admin/users', {
  summary: '创建用户（管理员）',
  tags: ['系统管理'],
  request: { body: { content: { 'application/json': { schema: userCreateBody } } } },
  responses: { 201: json(User, 'Created') },
});
path('patch', '/admin/users/{id}', {
  summary: '更新用户角色/状态/口令（管理员）',
  tags: ['系统管理'],
  request: { params: idParams, body: { content: { 'application/json': { schema: userUpdateBody } } } },
  responses: { 200: json(User) },
});
path('get', '/admin/audit-logs', {
  summary: '审计日志（管理员）',
  tags: ['系统管理'],
  request: { query: auditListQuery },
  responses: { 200: json(pageResponse(AuditLog)) },
});

path('get', '/system/dashboard', {
  summary: '驾驶舱统计',
  tags: ['系统'],
  responses: { 200: json(z.record(z.unknown())) },
});
path('get', '/system/ontology', {
  summary: '图谱本体（实体类型与关系类型）',
  tags: ['系统'],
  responses: { 200: json(z.object({ entityTypes: z.array(z.record(z.unknown())), relationTypes: z.array(z.record(z.unknown())) })) },
});
path('get', '/system/retrieval', {
  summary: '检索索引状态（管理员）',
  tags: ['系统'],
  responses: { 200: json(z.object({ documents: z.number().int(), terms: z.number().int(), builtAt: z.string() })) },
});
path('get', '/system/health', {
  summary: '依赖健康与队列状态（管理员）',
  tags: ['系统'],
  responses: { 200: json(z.record(z.unknown())) },
});

registry.registerPath({
  method: 'get',
  path: '/health/live',
  summary: '存活探针',
  tags: ['探针'],
  responses: { 200: json(z.object({ status: z.string() })) },
});
registry.registerPath({
  method: 'get',
  path: '/health/ready',
  summary: '就绪探针（数据库与 Neo4j）',
  tags: ['探针'],
  responses: {
    200: json(z.object({ ok: z.boolean(), checks: z.record(z.boolean()) })),
    503: { description: '依赖未就绪', content: { 'application/json': { schema: z.object({ ok: z.boolean(), checks: z.record(z.boolean()) }) } } },
  },
});

export function buildOpenApiDocument() {
  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: '课程知识图谱与智能问答系统 API',
      version: '1.0.0',
      description:
        '企业版接口契约。认证使用 Bearer access token；刷新令牌通过 httpOnly Cookie 自动轮换。所有错误返回 RFC 7807 Problem+JSON。',
    },
    servers: [{ url: `http://localhost:${config.port}`, description: '本地开发' }],
    tags: [
      { name: '认证' },
      { name: '课程' },
      { name: '知识抽取' },
      { name: '知识治理' },
      { name: '知识图谱' },
      { name: '问答' },
      { name: '导入' },
      { name: '系统管理' },
      { name: '系统' },
      { name: '探针' },
    ],
  });
}

export const openApiDocument = buildOpenApiDocument();
