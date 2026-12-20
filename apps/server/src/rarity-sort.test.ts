import { afterAll, beforeAll, expect, it } from 'vitest';
import { searchCards, upsertCards } from './cards.js';
import { createDb, type Db } from './db/index.js';

let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  const d = await createDb('memory://');
  db = d.db;
  close = d.close;
  const mk = (number: string, rarity: string) => ({
    number,
    name: number,
    type: 'character' as const,
    set: 'T',
    keywords: [],
    text: '',
    rarity,
  });
  await upsertCards(db, [
    mk('T-1', 'UR'),
    mk('T-2', 'C'),
    mk('T-3', '※SR'),
    mk('T-4', 'SR'),
    mk('T-5', 'U'),
    mk('T-6', 'PR'),
    mk('T-7', 'RR'),
    mk('T-8', '※C'),
    mk('T-9', 'CR'),
  ]);
});
afterAll(() => close());

it('sorts by rarity strength, not alphabet, with Shining printings just above their plain rarity', async () => {
  const q = { sort: 'rarity' as const, dir: 'asc' as const, limit: 50, offset: 0 };
  const asc = (await searchCards(db, q)).cards.map((c) => c.rarity);
  expect(asc).toEqual(['PR', 'C', '※C', 'U', 'RR', 'SR', '※SR', 'CR', 'UR']);
  const desc = (await searchCards(db, { ...q, dir: 'desc' })).cards.map((c) => c.rarity);
  expect(desc).toEqual([...asc].reverse());
});
