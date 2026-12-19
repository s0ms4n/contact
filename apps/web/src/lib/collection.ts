import type { Card } from './cards';

export interface Owned {
  qty: number;
  foilQty: number;
}
export type OwnedMap = ReadonlyMap<string, Owned>;
export const MAX_COPIES = 99;

export const ownedCount = (o: Owned | undefined) => (o ? o.qty + o.foilQty : 0);

export interface ParsedLine {
  number: string;
  qty: number;
  foilQty: number;
}

const NUMBER = /^※?[A-Za-z0-9]+-[A-Za-z0-9]+$/;

/**
 * Reads a pasted list or CSV. Each line needs a card number; the first whole number found is the quantity
 * (default 1) and a second one is the foil quantity. Header lines and anything without a card number are skipped
 * and counted, so the user can be told. Accepts "BP01-C01,2,1", "2x BP01-C01", "BP01-C01 x2" and tab/semicolon separators.
 */
export function parseCollectionText(text: string): { lines: ParsedLine[]; skipped: number } {
  const lines: ParsedLine[] = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tokens = line.split(/[\s,;\t]+/).filter(Boolean);
    let number = '';
    const ints: number[] = [];
    for (const t of tokens) {
      const t2 = t.replace(/^"|"$/g, '');
      if (!number && NUMBER.test(t2)) number = t2.toUpperCase().replace(/^※/, '');
      else {
        const m = /^(?:x?(\d{1,6})x?)$/i.exec(t2);
        if (m) ints.push(Number(m[1]));
      }
    }
    if (!number) {
      skipped++;
      continue;
    }
    lines.push({
      number,
      qty: Math.min(MAX_COPIES, ints[0] ?? 1),
      foilQty: Math.min(MAX_COPIES, ints[1] ?? 0),
    });
  }
  return { lines, skipped };
}

/** Per-set progress counting distinct cards owned (variants and unreleased cards excluded from the total). */
export function setProgress(cards: readonly Card[], owned: OwnedMap) {
  const out = new Map<string, { owned: number; total: number }>();
  for (const c of cards) {
    if (c.variant || (c.status && c.status !== 'released')) continue;
    const p = out.get(c.set) ?? { owned: 0, total: 0 };
    p.total++;
    // any printing of the same card counts (copyKey groups variants)
    if (ownedCount(owned.get(c.number)) > 0) p.owned++;
    out.set(c.set, p);
  }
  return out;
}
