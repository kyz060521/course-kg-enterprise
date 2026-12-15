import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { corpusUpload } from '../middleware/upload.js';
import { writeLimiter } from '../middleware/rate-limit.js';
import { corpusImportFields, extractionCreateBody, jobListQuery } from '../schemas/imports.js';
import { idParams } from '../schemas/common.js';
import { errors } from '../core/errors.js';
import { contextOf } from './_context.js';
import { pageOf } from './_paginate.js';

export function importRoutes({
  corpusImportService,
  extractionService,
  importService,
  auth,
  limiters = {},
}) {
  const router = Router();
  const writeRateLimiter = limiters.writeLimiter ?? writeLimiter;
  router.use(auth.authenticate);

  router.post(
    '/corpus',
    auth.requireMinimumRole('editor'),
    writeRateLimiter,
    corpusUpload,
    validate({ body: corpusImportFields }),
    async (req, res) => {
      if (!req.file) throw errors.validation('请上传语料文件（字段名 file）');
      const job = await corpusImportService.createJob({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        ...req.valid.body,
        ...contextOf(req),
      });
      res.status(202).json(job);
    },
  );

  router.post('/extractions', auth.requireMinimumRole('editor'), validate({ body: extractionCreateBody }), async (req, res) => {
    const job = await extractionService.createJob({ ...req.valid.body, ...contextOf(req) });
    res.status(202).json(job);
  });

  router.get('/jobs', validate({ query: jobListQuery }), async (req, res) => {
    res.json(pageOf(await importService.list(req.valid.query), req.valid.query));
  });

  router.get('/jobs/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await importService.get(req.valid.params.id));
  });

  router.post('/jobs/:id/retry', auth.requireMinimumRole('editor'), validate({ params: idParams }), async (req, res) => {
    res.json(await importService.retry(req.valid.params.id, contextOf(req)));
  });

  return router;
}
