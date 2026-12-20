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

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
});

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

export const MAX_COPIES = 99;
const copies = z.number().int().min(0).max(MAX_COPIES);

export const collectionEntrySchema = z.object({
  number: z.string().min(1).max(40),
  qty: copies,
  foilQty: copies.default(0),
});
export type CollectionEntry = z.infer<typeof collectionEntrySchema>;

/** Set one card's counts (0 and 0 removes it from the collection). */
export const collectionSetSchema = z.object({ qty: copies, foilQty: copies.default(0) });

/** Bulk import: `set` replaces counts for the listed cards, `add` adds to what you already have. Other cards are untouched. */
export const collectionImportSchema = z.object({
  mode: z.enum(['set', 'add']),
  entries: z.array(collectionEntrySchema).min(1).max(5000),
});
export type CollectionImport = z.infer<typeof collectionImportSchema>;

export const profileSettingsSchema = z.object({ visibility: z.enum(['public', 'private']) });
