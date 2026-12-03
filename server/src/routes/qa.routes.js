import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { qaAskBody, qaHistoryQuery } from '../schemas/qa.js';
import { contextOf } from './_context.js';
import { pageOf } from './_paginate.js';

export function qaRoutes({ qaService, auth }) {
  const router = Router();
  router.use(auth.authenticate);

  router.post('/ask', validate({ body: qaAskBody }), async (req, res) => {
    const result = await qaService.ask({ ...req.valid.body, ...contextOf(req) });
    res.json(result);
  });

  router.get('/history', validate({ query: qaHistoryQuery }), async (req, res) => {
    res.json(pageOf(await qaService.history(req.user.id, req.valid.query), req.valid.query));
  });

  return router;
}
