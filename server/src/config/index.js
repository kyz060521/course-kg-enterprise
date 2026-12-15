import { config as loadEnv } from 'dotenv';
import { z } from 'zod';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');

// .env 只作为本地开发输入；生产环境由编排系统注入真实环境变量。
loadEnv({ path: path.join(serverRoot, '.env'), quiet: true });

const DEV_ACCESS_SECRET = 'dev-only-access-secret-please-change-32chars';
const DEV_REFRESH_SECRET = 'dev-only-refresh-secret-please-change-32chars';

const rawSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().startsWith('/').default('/api/v1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  CORS_ORIGINS: z.string().default('http://localhost:5175,http://127.0.0.1:5175'),

  DATABASE_URL: z.string().min(1).default('postgres://course_kg:course_kg_dev@127.0.0.1:55432/course_kg'),
  DB_POOL_MIN: z.coerce.number().int().min(0).default(2),
  DB_POOL_MAX: z.coerce.number().int().min(1).default(10),

  NEO4J_URI: z.string().min(1).default('bolt://127.0.0.1:7687'),
  NEO4J_USER: z.string().min(1).default('neo4j'),
  NEO4J_PASSWORD: z.string().default('course_kg_dev_password'),

  // 可选加速层：留空则缓存与共享限流自动降级
  REDIS_URL: z.string().default(''),
  CACHE_SEARCH_TTL_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),

  JWT_ACCESS_SECRET: z.string().min(32).default(DEV_ACCESS_SECRET),
  JWT_REFRESH_SECRET: z.string().min(32).default(DEV_REFRESH_SECRET),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),

  BOOTSTRAP_ADMIN_EMAIL: z.string().email().default('admin@course-kg.local'),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(10).default('Admin@123456'),
  BOOTSTRAP_ADMIN_NAME: z.string().default('系统管理员'),

  LLM_PROVIDER: z.enum(['ark', 'openai', 'mock']).default('mock'),
  LLM_BASE_URL: z.string().url().default('https://ark.cn-beijing.volces.com/api/v3'),
  LLM_API_KEY: z.string().default(''),
  LLM_MODEL: z.string().default(''),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).default(60000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(200),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(3).default(10),

  STORAGE_DIR: z.string().default(''),
  JOB_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(2000),

  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(100).default(20),
  METRICS_TOKEN: z.string().min(8).default('dev-metrics-token'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
});

const parsed = rawSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
  throw new Error(`环境变量配置非法:\n${issues.join('\n')}`);
}

const env = parsed.data;

if (env.NODE_ENV === 'production') {
  const problems = [];
  if (env.JWT_ACCESS_SECRET === DEV_ACCESS_SECRET) problems.push('JWT_ACCESS_SECRET 仍为开发默认值');
  if (env.JWT_REFRESH_SECRET === DEV_REFRESH_SECRET) problems.push('JWT_REFRESH_SECRET 仍为开发默认值');
  if (!env.LLM_API_KEY && env.LLM_PROVIDER !== 'mock') problems.push('LLM_PROVIDER 非 mock 时必须提供 LLM_API_KEY');
  if (!env.LLM_MODEL && env.LLM_PROVIDER !== 'mock') problems.push('LLM_PROVIDER 非 mock 时必须提供 LLM_MODEL');
  if (env.BOOTSTRAP_ADMIN_PASSWORD === 'Admin@123456') problems.push('BOOTSTRAP_ADMIN_PASSWORD 仍为演示口令');
  if (problems.length > 0) {
    throw new Error(`生产环境配置不安全:\n- ${problems.join('\n- ')}`);
  }
}

export const config = Object.freeze({
  nodeEnv: env.NODE_ENV,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: env.PORT,
  apiPrefix: env.API_PREFIX,
  logLevel: env.LOG_LEVEL,
  trustProxy: env.TRUST_PROXY,
  corsOrigins: env.CORS_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean),
  serverRoot,
  db: {
    url: env.DATABASE_URL,
    poolMin: env.DB_POOL_MIN,
    poolMax: env.DB_POOL_MAX,
  },
  neo4j: {
    uri: env.NEO4J_URI,
    user: env.NEO4J_USER,
    password: env.NEO4J_PASSWORD,
  },
  redis: {
    url: env.REDIS_URL,
  },
  cache: {
    searchTtlSeconds: env.CACHE_SEARCH_TTL_SECONDS,
  },
  auth: {
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    cookieSecure: env.COOKIE_SECURE,
    cookieName: 'kg_refresh',
    bcryptRounds: env.BCRYPT_ROUNDS,
  },
  bootstrapAdmin: {
    email: env.BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
    password: env.BOOTSTRAP_ADMIN_PASSWORD,
    name: env.BOOTSTRAP_ADMIN_NAME,
  },
  llm: {
    provider: env.LLM_PROVIDER,
    baseUrl: env.LLM_BASE_URL,
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL,
    timeoutMs: env.LLM_TIMEOUT_MS,
    maxRetries: env.LLM_MAX_RETRIES,
  },
  rateLimit: {
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    authMax: env.AUTH_RATE_LIMIT_MAX,
  },
  upload: {
    maxBytes: env.MAX_UPLOAD_MB * 1024 * 1024,
    maxMb: env.MAX_UPLOAD_MB,
  },
  storage: {
    dir: env.STORAGE_DIR || path.join(serverRoot, '.storage'),
  },
  jobs: {
    pollIntervalMs: env.JOB_POLL_INTERVAL_MS,
  },
  metricsToken: env.METRICS_TOKEN,
});

export { serverRoot };
