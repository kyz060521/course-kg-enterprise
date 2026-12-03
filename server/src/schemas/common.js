import { z } from 'zod';

export const uuid = z.string().uuid('必须是合法的 UUID');

export const idParams = z.object({ id: uuid });

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const reviewStatus = z.enum(['pending', 'approved', 'rejected']);

export const reviewBody = z.object({
  ids: z.array(uuid).min(1).max(200),
  status: reviewStatus,
});

export const okSchema = z.object({
  success: z.boolean(),
});

export function csvArray(value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) return value.flatMap((item) => String(item).split(',')).filter(Boolean);
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}
