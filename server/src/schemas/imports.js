import { z } from 'zod';
import { paginationQuery } from './common.js';

export const jobListQuery = paginationQuery.extend({
  status: z.enum(['queued', 'running', 'succeeded', 'partial', 'failed']).optional(),
  type: z.enum(['corpus', 'extraction']).optional(),
});

export const corpusImportFields = z.object({
  courseTitle: z.string().max(200).optional(),
  courseCode: z
    .string()
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  courseDescription: z.string().max(2000).optional(),
});

export const extractionCreateBody = z.object({
  courseId: z.string().uuid().optional().nullable(),
});

export const auditListQuery = paginationQuery.extend({
  action: z.string().max(64).optional(),
});
