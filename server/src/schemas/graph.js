import { z } from 'zod';
import { csvArray, uuid } from './common.js';

export const graphQuery = z.object({
  courseId: uuid.optional(),
  status: z.enum(['all', 'pending', 'approved', 'rejected']).default('approved'),
  nodeTypes: z.preprocess(csvArray, z.array(z.string().max(40)).max(20).optional()),
  relationTypes: z.preprocess(csvArray, z.array(z.string().max(40)).max(20).optional()),
  limit: z.coerce.number().int().min(1).max(1000).default(300),
});

export const graphSearchQuery = z.object({
  q: z.string().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(30).default(10),
});

export const neighborsQuery = z.object({
  depth: z.coerce.number().int().min(1).max(3).default(1),
});
