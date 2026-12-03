import client from 'prom-client';

export const metricsRegistry = new client.Registry();
client.collectDefaultMetrics({ register: metricsRegistry, prefix: 'course_kg_' });

const httpRequestsTotal = new client.Counter({
  name: 'course_kg_http_requests_total',
  help: 'HTTP 请求总数',
  labelNames: ['method', 'route', 'status'],
  registers: [metricsRegistry],
});

const httpDuration = new client.Histogram({
  name: 'course_kg_http_request_duration_seconds',
  help: 'HTTP 请求耗时分布',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5, 10],
  registers: [metricsRegistry],
});

const llmCallsTotal = new client.Counter({
  name: 'course_kg_llm_calls_total',
  help: 'LLM 调用次数',
  labelNames: ['provider', 'operation', 'outcome'],
  registers: [metricsRegistry],
});
const llmDuration = new client.Histogram({
  name: 'course_kg_llm_call_duration_seconds',
  help: 'LLM 调用耗时',
  labelNames: ['provider', 'operation'],
  buckets: [0.2, 0.5, 1, 2, 5, 10, 30, 60],
  registers: [metricsRegistry],
});

export function observeLlm(provider, operation, outcome, durationMs) {
  llmCallsTotal.inc({ provider, operation, outcome });
  llmDuration.observe({ provider, operation }, durationMs / 1000);
}

export function metricsMiddleware(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.baseUrl || 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequestsTotal.inc(labels);
    httpDuration.observe(labels, Number(process.hrtime.bigint() - start) / 1e9);
  });
  next();
}

export async function metricsEndpoint(req, res) {
  const token = (req.get('authorization') ?? '').replace(/^Bearer /, '');
  if (token !== req.app.get('metricsToken')) {
    return res.status(404).end();
  }
  res.set('Content-Type', metricsRegistry.contentType);
  res.end(await metricsRegistry.metrics());
}
