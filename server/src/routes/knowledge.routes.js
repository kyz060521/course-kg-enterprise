import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { idParams } from '../schemas/common.js';
import {
  entityCreateBody,
  entityListQuery,
  entityUpdateBody,
  relationCreateBody,
  relationListQuery,
  reviewEntitiesBody,
  reviewRelationsBody,
} from '../schemas/knowledge.js';
import { contextOf } from './_context.js';
import { pageOf } from './_paginate.js';

export function knowledgeRoutes({ knowledgeService, auth }) {
  const router = Router();

  router.get('/entities', auth.authenticate, validate({ query: entityListQuery }), async (req, res) => {
    res.json(pageOf(await knowledgeService.listEntities(req.valid.query), req.valid.query));
  });

  router.post(
    '/entities',
    auth.authenticate,
    auth.requireMinimumRole('editor'),
    validate({ body: entityCreateBody }),
    async (req, res) => {
      const entity = await knowledgeService.createEntity(req.valid.body, contextOf(req));
      res.status(201).json(entity);
    },
  );

  router.post(
    '/entities/review',
    auth.authenticate,
    auth.requireMinimumRole('editor'),
    validate({ body: reviewEntitiesBody }),
    async (req, res) => {
      res.json(await knowledgeService.reviewEntities(req.valid.body, contextOf(req)));
    },
  );

  router.get('/entities/:id', auth.authenticate, validate({ params: idParams }), async (req, res) => {
    res.json(await knowledgeService.getEntityDetail(req.valid.params.id));
  });

  router.patch(
    '/entities/:id',
    auth.authenticate,
    auth.requireMinimumRole('editor'),
    validate({ params: idParams, body: entityUpdateBody }),
    async (req, res) => {
      res.json(await knowledgeService.updateEntity(req.valid.params.id, req.valid.body, contextOf(req)));
    },
  );

  router.delete('/entities/:id', auth.authenticate, auth.requireRole('admin'), validate({ params: idParams }), async (req, res) => {
    await knowledgeService.deleteEntity(req.valid.params.id, contextOf(req));
    res.json({ success: true });
  });

  router.get('/relations', auth.authenticate, validate({ query: relationListQuery }), async (req, res) => {
    res.json(pageOf(await knowledgeService.listRelations(req.valid.query), req.valid.query));
  });

  router.post(
    '/relations',
    auth.authenticate,
    auth.requireMinimumRole('editor'),
    validate({ body: relationCreateBody }),
    async (req, res) => {
      const relation = await knowledgeService.createRelation(req.valid.body, contextOf(req));
      res.status(201).json(relation);
    },
  );

  router.post(
    '/relations/review',
    auth.authenticate,
    auth.requireMinimumRole('editor'),
    validate({ body: reviewRelationsBody }),
    async (req, res) => {
      res.json(await knowledgeService.reviewRelations(req.valid.body, contextOf(req)));
    },
  );

  return router;
}
