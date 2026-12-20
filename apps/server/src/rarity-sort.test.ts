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
  // inserted in scrambled order; T-U and T-V are equally rare, so they follow card-number order
  await upsertCards(db, [
    mk('T-01', '※RR'),
    mk('T-02', 'GR'),
    mk('T-03', '※ER'),
    mk('T-04', 'C'),
    mk('T-05', '※SPR'),
    mk('T-06', 'RR'),
    mk('T-07', 'CR'),
    mk('T-08', 'ER'),
    mk('T-09', '※CR'),
    mk('T-10', 'SR'),
    mk('T-11', '※GR'),
    mk('T-V', 'SPR'),
    mk('T-U', 'U'),
    mk('T-12', 'PR'),
    mk('T-13', '※SR'),
    mk('T-14', '※C'),
  ]);
});
afterAll(() => close());

it('sorts by the booster pull-rate order, not alphabet, with each Shining rarity in its own place', async () => {
  const q = { sort: 'rarity' as const, dir: 'asc' as const, limit: 50, offset: 0 };
  const asc = (await searchCards(db, q)).cards.map((c) => c.rarity);
  expect(asc).toEqual([
    'PR',
    'C',
    '※C', // no table entry: just above its plain card
    'U',
    'SPR',
    'ER',
    'SR',
    'CR',
    'GR',
    'RR',
    '※ER',
    '※SR', // no table entry: between the Shining ER and GR
    '※GR',
    '※SPR',
    '※CR',
    '※RR',
  ]);
  const desc = (await searchCards(db, { ...q, dir: 'desc' })).cards.map((c) => c.rarity);
  // U and SPR are equally rare, so they stay in card-number order in either direction
  expect(desc).toEqual([...asc].reverse().map((r) => (r === 'U' ? 'SPR' : r === 'SPR' ? 'U' : r)));
});
