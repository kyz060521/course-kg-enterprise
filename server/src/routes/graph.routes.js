import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { graphQuery, graphSearchQuery, neighborsQuery } from '../schemas/graph.js';
import { idParams } from '../schemas/common.js';
import { contextOf } from './_context.js';

export function graphRoutes({ graphService, auth }) {
  const router = Router();
  router.use(auth.authenticate);

  router.get('/', validate({ query: graphQuery }), async (req, res) => {
    res.json(await graphService.getGraph(req.valid.query));
  });

  router.get('/search', validate({ query: graphSearchQuery }), async (req, res) => {
    res.json({ items: await graphService.search(req.valid.query.q, req.valid.query.limit) });
  });

  router.get('/stats', async (_req, res) => {
    res.json(await graphService.stats());
  });

  router.get('/nodes/:id/neighbors', validate({ params: idParams, query: neighborsQuery }), async (req, res) => {
    res.json(await graphService.neighbors(req.valid.params.id, req.valid.query.depth));
  });

  router.post('/rebuild', auth.requireRole('admin'), async (req, res) => {
    res.json(await graphService.rebuild(contextOf(req)));
  });

  return router;
}
