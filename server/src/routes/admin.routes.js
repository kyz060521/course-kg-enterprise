import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { idParams } from '../schemas/common.js';
import { userCreateBody, userListQuery, userUpdateBody } from '../schemas/auth.js';
import { auditListQuery } from '../schemas/imports.js';
import { contextOf } from './_context.js';
import { pageOf } from './_paginate.js';

export function adminRoutes({ userAdminService, auditRepository, auth }) {
  const router = Router();
  router.use(auth.authenticate, auth.requireRole('admin'));

  router.get('/users', validate({ query: userListQuery }), async (req, res) => {
    res.json(pageOf(await userAdminService.list(req.valid.query), req.valid.query));
  });

  router.post('/users', validate({ body: userCreateBody }), async (req, res) => {
    const user = await userAdminService.create(req.valid.body, contextOf(req));
    res.status(201).json(user);
  });

  router.patch('/users/:id', validate({ params: idParams, body: userUpdateBody }), async (req, res) => {
    const user = await userAdminService.update(req.valid.params.id, req.valid.body, contextOf(req));
    res.json(user);
  });

  router.get('/audit-logs', validate({ query: auditListQuery }), async (req, res) => {
    res.json(pageOf(await auditRepository.list(req.valid.query), req.valid.query));
  });

  return router;
}
