/** Named readings of ambiguous rules. Flip one here when an official clarification arrives. */
export interface Rulings {
  /** R8: does a player's Add Scene step run on their very first turn? (The starting Scene already counts.) */
  firstTurnAddsScene: boolean;
  /** The Contact phase is skipped for this many turns at the start of the game. */
  contactSkippedTurns: number;
  handLimit: number;
}

export const defaultRulings: Rulings = {
  firstTurnAddsScene: false,
  contactSkippedTurns: 2,
  handLimit: 10,
};
