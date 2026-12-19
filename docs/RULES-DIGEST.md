# Rules digest

Sources, in order of authority:

1. Official Kayou Comprehensive Regulation. We don't have the original. We use v1.0.0 as summarised by the
   fan-made [Tier 4 Complete Guide](https://tier4.club/wp-content/uploads/2026/04/MLP-TCG-Complete-Guide.pdf) (April 2026,
   98 pages, text in `source-tier4-guide.txt`). **This is what the engine implements.**
2. The translated PDF from the original brief (`source-translated-pdf.txt`, 8 pages). It's an older translation of the
   Chinese rules. Where it disagrees with source 1, source 1 wins. The differences are listed at the bottom.
3. Card text beats these rules (101.1 in the PDF) and official Q&A beats card text.

If we get the official English v1.3.0 regulation, it replaces source 1 and the diff goes into `docs/rulings.md`.

## Vocabulary (use the official English terms in the UI)

Force of Harmony = cost. Inspiration = power. Scene Area = lands. Adventure Area (3 lanes) = board.
Retirement Area = discard. Contact (a phase, and a lane fight, also called a "conversation"). Promote and Intervene
are the two actions for an uncontested lane. Appear = enters. Farewell = leaves. Pre-plan = fires when a Plan is
removed. Adorn = attach an item. Ins Boost = a Scene's combat boost. Explore = a Scene's Main Phase ability.
Presents and Treats = tokens.

## Deck

50 Main (Character, Event, Item), 15 Scene, 4 Story (same main title, stages I-IV), 1 Main Character.
Max 4 per card number, foil/Shining variants share a number, Everyday scenes are unlimited.

## Setup

Shuffle Main and Scene decks, the opponent cuts. Main Character goes left of the 4 Stories (I to IV). Coin flip for first
player. Draw 5 with **one free mulligan** (shuffle back, draw 5). Top 4 cards of the Main Deck go face-down on the
stages as **Plans** (nobody may look, not even you). Place 1 Scene: the **first player's face-down, the second player's
face-up**.

## Turn

1. **Start**: untap everything; draw 1 (skip on the game's first turn; an empty deck loses); flip the top Scene face-up into
   the Scene Area (skip if empty); then start-of-turn effects and unwrapping Presents.
2. **Main** (only the turn player acts, there is no Main Phase 2): pay Force of Harmony by tapping Scenes (face-down
   Scenes still tap). Play Characters into an empty lane, play Events (-> Retirement), Adorn Items (1 per Character; it
   retires with the Character), activate abilities (tap abilities, Plan abilities, Explore).
3. **Contact** (skipped on the first 2 turns of the game): lanes resolve Left, Middle, Right, one at a time.
   - Both have a Character: Contact. The turn player may flip any number of face-up Scenes face-down for Ins Boosts
     (a boost names a character), then the opponent does, then totals compare. Higher wins; a **tie retires both**.
     The loser goes to Retirement (with Farewell, and its Item). It's automatic: nobody may decline.
   - Only the turn player has a Character: choose **Promote** or **Intervene**.
     - Promote: move the Main Character up one stage (first Promote goes to stage I). **Blocked while the opponent
       has a Plan on the stage you'd move to.** Fire the Story card's effect. Stage IV wins.
     - Intervene: remove the opponent's **lowest-stage** Plan, flipped face-up. If it has Pre-plan, resolve it.
       Otherwise it goes to its owner's hand.
   - Otherwise skip the lane.
4. **End**: "until end of turn" effects end; discard to 10 (no triggers).

## Winning

Main Character reaches stage IV (a rule action, nothing can stop it), or the opponent must draw from an empty Main Deck.

## Timing and the "chain": decided (and see SIMULATOR-DESIGN.md)

The guide states: "You can only play cards during your own Main Phase. There are no instants or interrupts."
The only moments a non-turn player acts are the opponent's **Ins Boosts** during Contact (alternating, turn player first,
any number each). There is **no stack and no response window**, so Contact will **not** implement spell chains.
What we build instead, for the same clarity and feel:

- A **resolution queue**: triggers (Appear, Farewell, Pre-plan, Story) resolve one at a time with an animated, visible
  log. Simultaneous triggers: one owner orders their own; across players, the non-turn player's first (PDF 501.1.1).
  Triggers created mid-resolution wait until the current one finishes (501.1.2).
- A **Contact panel** per lane, showing both Inspiration totals live as boosts are flipped, then the result.
  The engine keeps a priority hook so that a future set adding an interrupt (or the official regulation, if it differs)
  can enable windows without a rewrite, but it's off and untested for now.

## Rulings still open (configurable in `rulings.ts` when added)

- R1 Can a tapped Scene (used for Harmony) still flip for an Ins Boost? The guide's text says a Scene can do either,
  the English Q&A doesn't exist yet. Default: yes. Tapping and flipping are separate states.
- R2 Presents: are they unwrapped only at the start of your own turn, or at the start of any turn (one retailer page
  says "yours or theirs")? Default: your own turn only (the guide's wording).
- R3 Can a Character played this turn take part in Contact? Nothing forbids it. Default: yes.
- R4 Tapped Characters in Contact: no rule says tapping matters. Default: no effect.
- R5 When a Plan with no Pre-plan returns to hand and your hand is over 10: normal End-Phase discard.
- R6 Scene Deck empty: skip the step, no loss.
- R7 Does a character being the _only_ one in a lane let it act when the opposing lane was emptied mid-Contact (e.g. a
  Farewell retires the opponent)? Lanes resolve strictly one at a time, so a lane's state is read when it comes up.

## Differences: translated PDF vs English regulation v1.0.0 (we follow the latter)

| Topic           | Translated PDF                               | English guide                                         |
| --------------- | -------------------------------------------- | ----------------------------------------------------- |
| Phase name      | Exchange                                     | Contact                                               |
| Draw 5          | no mulligan                                  | one free mulligan                                     |
| Starting Scene  | face-up for both                             | first player face-down, second face-up                |
| Plans           | Disrupt flips the plan at the matching stage | Intervene removes the **lowest-stage** Plan           |
| After Intervene | discard or return to hand per card           | Pre-plan fires; otherwise it goes to the owner's hand |
| Start of turn   | untap, draw, scene                           | adds unwrapping Presents                              |
| Term set        | Harmony, Rest Zone, Advance Story            | Force of Harmony, Retirement Area, Promote            |

## Rulings added while building the table (see `packages/engine/src/rulings.ts`)

- R8 A player's first turn doesn't add a Scene (the starting Scene is that Scene). From the guide's walkthrough.
- R9 Only the game's very first turn skips the draw. The guide's walkthrough also skips the second player's first
  draw, which contradicts its own rules text.
- R10 The 10-card hand limit is a warning at end of turn, not a block.
