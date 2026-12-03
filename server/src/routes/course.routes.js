import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { idParams } from '../schemas/common.js';
import { chunkListQuery, courseCreateBody, courseListQuery, courseUpdateBody } from '../schemas/course.js';
import { contextOf } from './_context.js';
import { pageOf } from './_paginate.js';

export function courseRoutes({ courseService, extractionService, auth }) {
  const router = Router();
  router.use(auth.authenticate);

  router.get('/', validate({ query: courseListQuery }), async (req, res) => {
    res.json(pageOf(await courseService.list(req.valid.query), req.valid.query));
  });

  router.post('/', auth.requireMinimumRole('editor'), validate({ body: courseCreateBody }), async (req, res) => {
    const course = await courseService.create({ ...req.valid.body, ...contextOf(req) });
    res.status(201).json(course);
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await courseService.get(req.valid.params.id));
  });

  router.patch('/:id', auth.requireMinimumRole('editor'), validate({ params: idParams, body: courseUpdateBody }), async (req, res) => {
    const course = await courseService.update(req.valid.params.id, req.valid.body, contextOf(req));
    res.json(course);
  });

  router.delete('/:id', auth.requireRole('admin'), validate({ params: idParams }), async (req, res) => {
    await courseService.remove(req.valid.params.id, contextOf(req));
    res.json({ success: true });
  });

  router.get('/:id/chunks', validate({ params: idParams, query: chunkListQuery }), async (req, res) => {
    res.json(pageOf(await courseService.listChunks(req.valid.params.id, req.valid.query), req.valid.query));
  });

  router.post('/:id/extractions', auth.requireMinimumRole('editor'), validate({ params: idParams }), async (req, res) => {
    const job = await extractionService.createJob({ courseId: req.valid.params.id, ...contextOf(req) });
    res.status(202).json(job);
  });

  return router;
}
