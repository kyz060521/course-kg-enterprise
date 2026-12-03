import { z } from 'zod';
import { paginationQuery } from './common.js';

export const loginBody = z.object({
  email: z.string().email('邮箱格式不正确').max(255),
  password: z.string().min(1, '请输入密码').max(128),
});

export const userCreateBody = z.object({
  email: z.string().email().max(255),
  password: z.string().min(10).max(128),
  name: z.string().min(1).max(80).optional(),
  role: z.enum(['admin', 'editor', 'viewer']).default('viewer'),
});

export const userUpdateBody = z
  .object({
    name: z.string().min(1).max(80).optional(),
    role: z.enum(['admin', 'editor', 'viewer']).optional(),
    status: z.enum(['active', 'disabled']).optional(),
    password: z.string().min(10).max(128).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: '至少提供一个待更新字段' });

export const userListQuery = paginationQuery.extend({
  q: z.string().max(100).optional(),
  role: z.enum(['admin', 'editor', 'viewer']).optional(),
  status: z.enum(['active', 'disabled']).optional(),
});
