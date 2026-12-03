import { z } from 'zod';
import { paginationQuery } from './common.js';

export const courseListQuery = paginationQuery.extend({
  q: z.string().max(100).optional(),
});

export const courseCreateBody = z.object({
  code: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/, '课程编码只能包含字母、数字、下划线与短横线'),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
});

export const courseUpdateBody = z
  .object({
    code: z
      .string()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个待更新字段' });

export const chunkListQuery = paginationQuery.extend({
  q: z.string().max(200).optional(),
});
