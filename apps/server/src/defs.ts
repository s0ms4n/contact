import type { CardDef } from '@contact/engine';
import { schema, type Db } from './db/index.js';

type Row = typeof schema.cards.$inferSelect;

export const rowToDef = (r: Row): CardDef => ({
  number: r.number,
  copyKey: r.copyKey,
  name: r.name,
  type: r.type as CardDef['type'],
  set: r.set,
  rarity: r.rarity ?? undefined,
  cost: r.cost ?? undefined,
  inspiration: r.inspiration ?? undefined,
  keywords: r.keywords,
  text: r.text,
  everyday: r.everyday || undefined,
  stage: (r.stage ?? undefined) as CardDef['stage'],
  storyTitle: r.storyTitle ?? undefined,
  status: (r.status ?? undefined) as CardDef['status'],
  effects: (r.effects ?? undefined) as CardDef['effects'],
});

/** Card definitions the rules engine needs, keyed by card number. Reload after a card import. */
export async function loadDefs(db: Db): Promise<Map<string, CardDef>> {
  const rows = await db.select().from(schema.cards);
  return new Map(rows.map((r) => [r.number, rowToDef(r)]));
}
