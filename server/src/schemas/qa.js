import { z } from 'zod';
import { paginationQuery, uuid } from './common.js';

export const qaAskBody = z.object({
  question: z.string().min(1, '请输入问题').max(2000, '问题过长'),
  courseId: uuid.optional().nullable(),
  topK: z.number().int().min(1).max(10).default(5),
});

export const qaHistoryQuery = paginationQuery.extend({
  q: z.string().max(200).optional(),
});
