import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { and, asc, eq, gte, ilike, lte, or, sql, type SQL } from 'drizzle-orm';
import { RARITY_RANK, cardFileSchema, type CardQuery, type ParsedCard } from '@contact/shared';
import { schema, type Db } from './db/index.js';

const { cards } = schema;

/** Insert or update cards by number. Returns how many rows were written. */
export async function upsertCards(db: Db, list: ParsedCard[]): Promise<number> {
  for (let i = 0; i < list.length; i += 200) {
    const rows = list.slice(i, i + 200).map((c) => ({
      number: c.number,
      copyKey: c.copyKey ?? c.number,
      name: c.name,
      type: c.type,
      set: c.set,
      rarity: c.rarity ?? null,
      cost: c.cost ?? null,
      inspiration: c.inspiration ?? null,
      keywords: c.keywords,
      text: c.text,
      everyday: c.everyday ?? false,
      stage: c.stage ?? null,
      storyTitle: c.storyTitle ?? null,
      artPath: c.artPath ?? null,
      artSource: c.artSource ?? null,
      status: c.status ?? null,
      variant: c.variant ?? null,
      errata: c.errata ?? null,
      effects: c.effects ?? null,
    }));
    await db
      .insert(cards)
      .values(rows)
      .onConflictDoUpdate({
        target: cards.number,
        set: {
          copyKey: sql`excluded.copy_key`,
          name: sql`excluded.name`,
          type: sql`excluded.type`,
          set: sql`excluded.set`,
          rarity: sql`excluded.rarity`,
          cost: sql`excluded.cost`,
          inspiration: sql`excluded.inspiration`,
          keywords: sql`excluded.keywords`,
          text: sql`excluded.text`,
          everyday: sql`excluded.everyday`,
          stage: sql`excluded.stage`,
          storyTitle: sql`excluded.story_title`,
          artPath: sql`coalesce(excluded.art_path, ${cards.artPath})`,
          artSource: sql`excluded.art_source`,
          status: sql`excluded.status`,
          variant: sql`excluded.variant`,
          errata: sql`excluded.errata`,
          effects: sql`excluded.effects`,
        },
      });
  }
  return list.length;
}

/** Load every `*.json` card file from a directory (the repo's data/cards). A missing directory is fine. */
export async function seedFromDir(db: Db, dir: string): Promise<{ files: number; cards: number }> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((n) => n.endsWith('.json'));
  } catch {
    return { files: 0, cards: 0 };
  }
  let total = 0;
  for (const n of names) {
    const parsed = cardFileSchema.parse(JSON.parse(await readFile(join(dir, n), 'utf8')));
    total += await upsertCards(db, parsed.cards);
  }
  return { files: names.length, cards: total };
}

/** Lowest to highest (the web app uses the same order). A Shining (※) printing sorts just above its plain rarity. */
const rankCase = (expr: SQL, fallback: string) =>
  sql`case ${expr} ${sql.raw(
    Object.entries(RARITY_RANK)
      .map(([r, n]) => `when '${r}' then ${n}`)
      .join(' '),
  )} else ${sql.raw(fallback)} end`;
const rarityRankSql = sql`(case when ${cards.rarity} like '※%' and ${cards.rarity} not in (${sql.raw(
  Object.keys(RARITY_RANK)
    .filter((r) => r.startsWith('※'))
    .map((r) => `'${r}'`)
    .join(','),
)}) then (${rankCase(sql`replace(${cards.rarity}, '※', '')`, '98')}) + 0.5 else (${rankCase(sql`${cards.rarity}`, '99')}) end)`;

const sortColumns = {
  number: cards.number,
  name: cards.name,
  cost: cards.cost,
  type: cards.type,
  set: cards.set,
  rarity: rarityRankSql,
} as const;

export async function searchCards(db: Db, q: CardQuery) {
  const csv = (s?: string) => (s ? s.split(',').filter(Boolean) : []);
  const where: (SQL | undefined)[] = [];
  if (q.q) {
    const like = `%${q.q.replace(/[%_\\]/g, '\\$&')}%`;
    where.push(or(ilike(cards.name, like), ilike(cards.text, like), ilike(cards.number, like)));
  }
  for (const [col, vals] of [
    [cards.type, csv(q.type)],
    [cards.set, csv(q.set)],
    [cards.rarity, csv(q.rarity)],
  ] as const) {
    if (vals.length) where.push(or(...vals.map((v) => eq(col, v))));
  }
  if (q.minCost !== undefined) where.push(gte(cards.cost, q.minCost));
  if (q.maxCost !== undefined) where.push(lte(cards.cost, q.maxCost));
  const cond = where.length ? and(...where) : undefined;
  const [rows, [count]] = await Promise.all([
    db
      .select()
      .from(cards)
      .where(cond)
      .orderBy(
        sql`${sortColumns[q.sort]} ${sql.raw(q.dir === 'desc' ? 'desc' : 'asc')} nulls last`,
        asc(cards.number),
      )
      .limit(q.limit)
      .offset(q.offset),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(cards)
      .where(cond),
  ]);
  return { total: count?.n ?? 0, cards: rows };
}
