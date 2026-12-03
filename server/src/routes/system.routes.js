import { Router } from 'express';
import { ONTOLOGY } from '../domain/ontology.js';

export function systemRoutes({ healthService, statsService, retrievalService, auth }) {
  const router = Router();
  router.use(auth.authenticate);

  router.get('/dashboard', async (_req, res) => {
    res.json(await statsService.dashboard());
  });

  router.get('/ontology', async (_req, res) => {
    res.json(ONTOLOGY);
  });

  router.get('/retrieval', auth.requireRole('admin'), async (_req, res) => {
    res.json(await retrievalService.stats());
  });

  router.get('/health', auth.requireRole('admin'), async (_req, res) => {
    res.json(await healthService.details());
  });

  return router;
}
