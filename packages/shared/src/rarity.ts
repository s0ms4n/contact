/**
 * How rare a printing is, lowest to highest, following the pull rates of a booster box. Printings that share a number
 * are equally rare (Uncommon and Sapphire Rare), so they fall back to card-number order. A Shining (※) printing is
 * listed on its own where it belongs, not next to its plain card.
 */
export const RARITY_RANK: Readonly<Record<string, number>> = {
  TK: 0,
  PR: 1,
  C: 2,
  U: 3,
  SPR: 3,
  R: 3.5, // not printed so far
  ER: 4,
  SR: 5,
  CR: 6,
  GR: 7,
  RR: 8,
  '※ER': 9,
  '※SR': 9.5, // not in the pull-rate table: placed with the other Shining spells and characters it sits beside
  '※GR': 10,
  '※SPR': 11,
  '※CR': 12,
  '※RR': 13,
  UR: 14, // not printed so far
};

/** The sort rank of a rarity such as `SR` or `※RR`. A Shining printing we have no entry for sits just above its plain one. */
export function rarityRank(rarity: string | undefined): number {
  const r = rarity ?? '';
  const known = RARITY_RANK[r];
  if (known !== undefined) return known;
  if (r.startsWith('※')) return (RARITY_RANK[r.slice(1)] ?? 98) + 0.5;
  return 99;
}
