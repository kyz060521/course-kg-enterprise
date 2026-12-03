import { z } from 'zod';
import { paginationQuery, reviewBody, reviewStatus, uuid } from './common.js';

export const entityListQuery = paginationQuery.extend({
  status: reviewStatus.optional(),
  type: z.string().max(40).optional(),
  q: z.string().max(200).optional(),
  courseId: uuid.optional(),
});

export const entityCreateBody = z.object({
  name: z.string().min(2).max(150),
  type: z.string().min(1).max(40),
  description: z.string().max(1000).optional(),
  courseId: uuid.optional(),
});

export const entityUpdateBody = z
  .object({
    name: z.string().min(2).max(150).optional(),
    type: z.string().min(1).max(40).optional(),
    description: z.string().max(1000).optional(),
    status: reviewStatus.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个待更新字段' });

export const relationListQuery = paginationQuery.extend({
  status: reviewStatus.optional(),
  type: z.string().max(40).optional(),
  q: z.string().max(200).optional(),
  courseId: uuid.optional(),
});

export const relationCreateBody = z.object({
  sourceEntityId: uuid,
  targetEntityId: uuid,
  type: z.string().min(1).max(40),
  confidence: z.number().min(0).max(1).optional(),
  courseIds: z.array(uuid).max(10).optional(),
});

export const reviewEntitiesBody = reviewBody;
export const reviewRelationsBody = reviewBody;
