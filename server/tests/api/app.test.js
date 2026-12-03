import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createTokenService } from '../../src/services/token.service.js';
import { createAuthService } from '../../src/services/auth.service.js';
import { hashPassword } from '../../src/utils/password.js';
import { uuid } from '../../src/utils/ids.js';

const adminId = uuid();
const viewerId = uuid();
const editorId = uuid();
const password = 'Course@2026';

let passwordHash;
let app;
let refreshRows;

function makeContainer() {
  const users = [
    { id: adminId, email: 'admin@test.local', passwordHash, name: '管理员', role: 'admin', status: 'active' },
    { id: viewerId, email: 'viewer@test.local', passwordHash, name: '访客', role: 'viewer', status: 'active' },
    { id: editorId, email: 'editor@test.local', passwordHash, name: '编辑', role: 'editor', status: 'active' },
  ];

  const userRepository = {
    findById: async (id) => users.find((user) => user.id === id) ?? null,
    findByEmail: async (email) => users.find((user) => user.email === email.toLowerCase()) ?? null,
    update: async (id, patch) => {
      const user = users.find((item) => item.id === id);
      Object.assign(user, patch);
      return user;
    },
    count: async () => users.length,
    countActiveAdmins: async () => users.filter((user) => user.role === 'admin' && user.status === 'active').length,
    list: async () => ({ items: users, total: users.length }),
    create: async (data) => ({ id: uuid(), ...data }),
  };

  const refreshTokenRepository = {
    create: async (data) => {
      const row = { id: uuid(), familyId: data.familyId, tokenHash: data.tokenHash, expiresAt: data.expiresAt, revokedAt: null, userId: data.userId };
      refreshRows.set(row.id, row);
      return row;
    },
    findById: async (id) => refreshRows.get(id) ?? null,
    findByHash: async (hash) => [...refreshRows.values()].find((row) => row.tokenHash === hash) ?? null,
    revoke: async (id) => {
      const row = refreshRows.get(id);
      if (row) row.revokedAt = new Date();
    },
    revokeFamily: async (familyId) => {
      for (const row of refreshRows.values()) if (row.familyId === familyId) row.revokedAt = new Date();
    },
    revokeAllForUser: async () => {},
    deleteExpired: async () => {},
    countActiveForUser: async () => 0,
  };

  const audit = { record: async () => {} };
  const tokenService = createTokenService({ userRepository, refreshTokenRepository });
  const authService = createAuthService({ userRepository, tokenService, auditService: audit });

  return {
    config: { apiPrefix: '/api/v1' },
    repositories: { users: userRepository, refreshTokens: refreshTokenRepository, audit: { list: async () => ({ items: [], total: 0 }) } },
    services: {
      tokenService,
      authService,
      userAdminService: { list: async () => ({ items: users, total: users.length }) },
      healthService: {
        ready: async () => ({ ok: true, checks: { database: true, neo4j: true } }),
        details: async () => ({ status: 'ok', checks: { database: true, neo4j: true } }),
      },
      statsService: { dashboard: async () => ({ courses: 1 }) },
      retrievalService: { stats: async () => ({ documents: 3, terms: 10, builtAt: new Date().toISOString() }) },
      qaService: {
        ask: async () => ({ answer: 'stub', citations: [], graphContext: [], matchedEntities: [], status: 'ok', latencyMs: 10, provider: 'mock' }),
        history: async () => ({ items: [], total: 0 }),
      },
      knowledgeService: {},
      courseService: {},
      importService: {},
      graphService: {},
      extractionService: {},
      corpusImportService: {},
    },
  };
}

beforeAll(async () => {
  passwordHash = await hashPassword(password);
  refreshRows = new Map();
  app = createApp(makeContainer());
});

async function loginAs(email) {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(response.status).toBe(200);
  return response.body.accessToken;
}

describe('认证与安全基线', () => {
  it('健康探针可用', async () => {
    const response = await request(app).get('/health/live');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('登录成功返回访问令牌并写入 httpOnly 刷新 Cookie', async () => {
    const response = await request(app).post('/api/v1/auth/login').send({ email: 'admin@test.local', password });
    expect(response.status).toBe(200);
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.user.role).toBe('admin');
    const cookie = response.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('kg_refresh=');
    expect(cookie).toContain('HttpOnly');
  });

  it('密码错误返回 401 Problem+JSON，不暴露账号是否存在', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.local', password: 'Wrong@123456' });
    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.body.code).toBe('INVALID_CREDENTIALS');
    expect(response.body.detail).toBe('账号或密码错误');
  });

  it('缺少令牌访问受保护接口返回 401', async () => {
    const response = await request(app).get('/api/v1/auth/me');
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('AUTHENTICATION_REQUIRED');
  });

  it('刷新令牌可轮换，旧令牌重放会被回收', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'viewer@test.local', password });
    const cookie = login.headers['set-cookie'][0].split(';')[0];
    const refresh = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(refresh.status).toBe(200);
    expect(refresh.body.accessToken).toEqual(expect.any(String));

    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('TOKEN_REVOKED');
  });

  it('viewer 访问管理员接口返回 403', async () => {
    const token = await loginAs('viewer@test.local');
    const response = await request(app).get('/api/v1/admin/users').set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('参数校验失败返回字段级错误', async () => {
    const token = await loginAs('viewer@test.local');
    const response = await request(app)
      .post('/api/v1/qa/ask')
      .set('Authorization', `Bearer ${token}`)
      .send({ question: '' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(response.body.errors[0].path).toBe('question');
  });

  it('未知路由返回 404 Problem+JSON', async () => {
    const response = await request(app).get('/api/v1/not-exists');
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('指标端点需要独立令牌，错误令牌返回 404', async () => {
    const denied = await request(app).get('/metrics').set('Authorization', 'Bearer wrong');
    expect(denied.status).toBe(404);
    const allowed = await request(app).get('/metrics').set('Authorization', 'Bearer dev-metrics-token');
    expect(allowed.status).toBe(200);
    expect(allowed.text).toContain('course_kg_http_requests_total');
  });

  it('OpenAPI 文档可访问且包含核心路径', async () => {
    const response = await request(app).get('/api/openapi.json');
    expect(response.status).toBe(200);
    expect(response.body.paths['/api/v1/qa/ask']).toBeTruthy();
    expect(response.body.components.securitySchemes.bearerAuth).toBeTruthy();
  });
});
