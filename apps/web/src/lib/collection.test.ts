import { describe, expect, it } from 'vitest';
import type { Card } from './cards';
import { parseCollectionText, setProgress } from './collection';

describe('parseCollectionText', () => {
  it('reads csv with a header, quantities and foils', () => {
    const r = parseCollectionText('number,qty,foil\nBP01-C01,2,1\nBP01-C02,3\n');
    expect(r).toEqual({
      lines: [
        { number: 'BP01-C01', qty: 2, foilQty: 1 },
        { number: 'BP01-C02', qty: 3, foilQty: 0 },
      ],
      skipped: 1,
    });
  });
  it('reads "2x CARD", "CARD x2", tabs and bare numbers', () => {
    const r = parseCollectionText('2x bp01-c01\nBP01-C02 x3\nBP01-C03\tx4\nSD01-001');
    expect(r.lines.map((l) => [l.number, l.qty])).toEqual([
      ['BP01-C01', 2],
      ['BP01-C02', 3],
      ['BP01-C03', 4],
      ['SD01-001', 1],
    ]);
  });
  it('skips junk and caps silly quantities', () => {
    const r = parseCollectionText('hello world\n\nBP01-C01,5000');
    expect(r.skipped).toBe(1);
    expect(r.lines[0]).toMatchObject({ qty: 99 });
  });
});

describe('setProgress', () => {
  const c = (number: string, x: Partial<Card> = {}): Card => ({
    number,
    copyKey: number,
    name: number,
    type: 'character',
    set: 'BP01',
    keywords: [],
    text: '',
    status: 'released',
    ...x,
  });
  it('counts distinct released, non-variant cards', () => {
    const cards = [
      c('A-1'),
      c('A-2'),
      c('A-3', { variant: 'art' }),
      c('A-4', { status: 'upcoming' }),
      c('B-1', { set: 'BP02' }),
    ];
    const p = setProgress(
      cards,
      new Map([
        ['A-1', { qty: 0, foilQty: 2 }],
        ['B-1', { qty: 0, foilQty: 0 }],
      ]),
    );
    expect(p.get('BP01')).toEqual({ owned: 1, total: 2 });
    expect(p.get('BP02')).toEqual({ owned: 0, total: 1 });
  });
});
