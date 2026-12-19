import { z } from 'zod';

export const usernameSchema = z
  .string()
  .min(3)
  .max(24)
  .regex(/^[A-Za-z0-9_-]+$/, 'letters, digits, _ and - only');

export const credentialsSchema = z.object({
  username: usernameSchema,
  password: z.string().min(8).max(200),
});
export type Credentials = z.infer<typeof credentialsSchema>;

export const cardQuerySchema = z.object({
  q: z.string().max(100).optional(),
  type: z.string().optional(),
  set: z.string().optional(),
  rarity: z.string().optional(),
  minCost: z.coerce.number().int().optional(),
  maxCost: z.coerce.number().int().optional(),
  sort: z.enum(['number', 'name', 'cost', 'type', 'set', 'rarity']).default('number'),
  dir: z.enum(['asc', 'desc']).default('asc'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});
export type CardQuery = z.infer<typeof cardQuerySchema>;
