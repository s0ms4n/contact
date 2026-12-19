/** Named readings of ambiguous rules. Flip one here when an official clarification arrives. */
export interface Rulings {
  /** R8: does a player's Add Scene step run on their very first turn? (The starting Scene already counts.) */
  firstTurnAddsScene: boolean;
  /** R9: does the second player skip the draw on their first turn too? */
  secondPlayerSkipsFirstDraw: boolean;
  /** The Contact phase is skipped for this many turns at the start of the game. */
  contactSkippedTurns: number;
  handLimit: number;
}

export const defaultRulings: Rulings = {
  firstTurnAddsScene: false,
  secondPlayerSkipsFirstDraw: false,
  contactSkippedTurns: 2,
  handLimit: 10,
};
