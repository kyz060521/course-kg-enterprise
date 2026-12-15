import { Router } from 'express';
import { createAuth } from '../middleware/auth.js';
import { authRoutes } from './auth.routes.js';
import { courseRoutes } from './course.routes.js';
import { knowledgeRoutes } from './knowledge.routes.js';
import { graphRoutes } from './graph.routes.js';
import { qaRoutes } from './qa.routes.js';
import { importRoutes } from './import.routes.js';
import { adminRoutes } from './admin.routes.js';
import { systemRoutes } from './system.routes.js';

export function buildApiRouter(container) {
  const auth = createAuth({
    tokenService: container.services.tokenService,
    userRepository: container.repositories.users,
  });
  const limiters = container.limiters ?? {};

  const router = Router();
  router.use('/auth', authRoutes({ ...container.services, auth, limiters }));
  router.use('/courses', courseRoutes({ ...container.services, auth }));
  router.use('/', knowledgeRoutes({ ...container.services, auth }));
  router.use('/graph', graphRoutes({ ...container.services, auth }));
  router.use('/qa', qaRoutes({ ...container.services, auth }));
  router.use('/imports', importRoutes({ ...container.services, auth, limiters }));
  router.use('/admin', adminRoutes({ ...container.services, auditRepository: container.repositories.audit, auth }));
  router.use('/system', systemRoutes({ ...container.services, auth }));

  return router;
}
