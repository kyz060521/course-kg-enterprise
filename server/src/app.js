import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/index.js';
import { requestContext } from './middleware/request-context.js';
import { httpLogger } from './middleware/http-logger.js';
import { apiLimiter } from './middleware/rate-limit.js';
import { metricsEndpoint, metricsMiddleware } from './middleware/metrics.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { openApiDocument } from './core/openapi.js';
import { buildApiRouter } from './routes/index.js';

export function createApp(container) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.set('metricsToken', config.metricsToken);

  app.use(requestContext);
  app.use(
    helmet({
      // API 与 Swagger 页面需要内联资源；对外 HTML 由 web 容器的 nginx 单独下发 CSP
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      maxAge: 600,
      exposedHeaders: ['X-Request-Id'],
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(httpLogger);
  app.use(metricsMiddleware);

  app.get('/health/live', (_req, res) => res.json({ status: 'ok' }));
  app.get('/health/ready', async (_req, res) => {
    const result = await container.services.healthService.ready();
    res.status(result.ok ? 200 : 503).json(result);
  });
  app.get('/metrics', metricsEndpoint);

  app.get('/api/openapi.json', (_req, res) => res.json(openApiDocument));
  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: '课程知识图谱 API',
      swaggerOptions: { persistAuthorization: true, displayRequestDuration: true, filter: true },
    }),
  );

  app.get(config.apiPrefix, (_req, res) => {
    res.json({
      name: '课程知识图谱与智能问答系统',
      version: '1.0.0',
      docs: '/api/docs',
      openapi: '/api/openapi.json',
    });
  });

  const limiters = container.limiters ?? { apiLimiter };
  app.use(config.apiPrefix, limiters.apiLimiter, buildApiRouter({ ...container, limiters }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
