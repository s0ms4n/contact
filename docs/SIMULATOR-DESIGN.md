# Simulator design: a shared table, not a rules robot

The goal is the feel of a good tabletop simulator: both players see the same board, **players trigger everything on
cards themselves**, and show what's happening with pings, arrows, tapping, modifiers and counters. The engine
automates only what is purely mechanical. Card text is shown beside the card; nobody has to teach the engine a card.

## What is automatic

| Step                       | Automatic behaviour                                                                                                                                                                                        |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Setup                      | Shuffle, draw 5, one free mulligan each, place 4 Plans, place the starting Scene (first player's face-down, second player's face-up), D20 roll-off: the higher roller chooses who goes first (ties reroll) |
| Start of turn              | Untap, draw 1 (not on the game's first turn), add the top Scene face-up (on every turn, first turns included, ruling R8)                                                                                   |
| Contact phase              | Skipped for the first two turns                                                                                                                                                                            |
| End of turn                | "Until end of turn" and "this Contact" modifiers expire                                                                                                                                                    |
| Game end                   | Stage IV reached, or drawing from an empty deck, ends the game                                                                                                                                             |
| Leaving the Adventure Area | Attached Items go to Retirement, Presents and Treats are removed, modifiers from that card end                                                                                                             |

Everything else is a player action, with **warnings instead of blocks** where the rules would object (not your turn,
a slot you can't use, hand over 10 at end of turn). Hard errors exist only for things that would corrupt the table
(an occupied slot, moving a card you don't own (never allowed), Promote into an opponent's Plan without `force`).

## What cards ask for

Read from all 722 distinct card texts in `data/cards` (counts are texts that mention the idea). Each maps to a table
action; none needs card-specific engine code.

| Need (texts)                                                                                      | Table action                                                                                                      |
| ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Choose a character and give +/- Inspiration, mostly until end of turn or this Contact (about 314) | `add_mod` with a duration; shown as a coloured badge, removable                                                   |
| Choose a target in either Adventure Area (319)                                                    | `arrow` / `ping` for targeting, then the action                                                                   |
| Draw (110), draw then discard                                                                     | `draw`, `move` hand to Retirement                                                                                 |
| Add a card to hand from Retirement or from a revealed set (62)                                    | `move` to hand                                                                                                    |
| Reveal the top N, pick one, rest to bottom or Retirement (28)                                     | `reveal_top` (public staging), then `move` each                                                                   |
| Look at the top N privately (10)                                                                  | `look_top` (private staging), then `move` or reorder                                                              |
| Put the top N of the deck into Retirement                                                         | `move` from deck, or `reveal_top` then `move`                                                                     |
| Retire a character (38)                                                                           | `arrow` or `ping` at the target; the **owner** retires it with their own `move`. Nobody moves an opponent's card. |
| Tap and untap (61), Adventure tap abilities                                                       | `tap`                                                                                                             |
| Flip a Scene for an Ins Boost or Explore (37)                                                     | `boost` (flip plus a Contact modifier), or `flip`                                                                 |
| Plans: look at, move, reveal (52)                                                                 | `intervene`, `move` to or from a Plan slot                                                                        |
| Story effects when promoted (about 180)                                                           | `promote` announces the Story card; the player applies its text                                                   |
| You win the game (43)                                                                             | automatic when Stage IV is reached                                                                                |
| Cost reduced or increased (50)                                                                    | `add_mod` with `cost`; `play` uses it                                                                             |
| Move a character to an empty Slot (12)                                                            | `move` within the Adventure Area, keeping its state                                                               |
| Presents and Treats on characters (89)                                                            | `create_token` (attach), unwrap = `move` the token to removed after its effect                                    |
| Adorn items (72), one per character                                                               | `play` an item onto a character; a second item replaces the first                                                 |
| Count-based bonuses ("for each...") (30), continuous bonuses                                      | player adds a modifier tied to its source card, so it ends when the source leaves                                 |
| Dice, coin                                                                                        | `roll`, `coin` (seeded, so replays match)                                                                         |
| Conditions ("if there is any... in your Retirement Area") (155)                                   | nothing: players read the public zones                                                                            |

No text in the corpus needs counters beyond Treats, so generic `marker` counters exist but are optional.

## The resolution zone (right side of the table)

Shows **what is going off right now and what it targets**, so both players can follow along. It never moves a card:
a spell can sit in the hand, an Appear effect on a character in play, an Event already in Retirement.

- State: `resolving[]` of `{ id, card, by, label?, targets[] }`, at most 6 at once, 10 targets each. In every view and snapshot.
- Actions: `resolve_start {card, label?, targets?}` (your own card, from hand, play, Scene Area, Retirement, staging or
  your Story cards), `resolve_target {entry, target, on?}` (toggle one target), `resolve_end {entry}`.
  Only the entry's owner can change or end it.
- **Automatic entries**: playing an Event (label "Event"), promoting (the Story card's effect), and an Intervene that
  reveals a Plan with a Pre-plan (owned by the Plan's owner, who decides what it does).
- **Privacy**: showing a card from your hand reveals that one card to your opponent and nothing else in the hand; when
  the entry ends it is hidden again. Targets must be cards both players can see (or your own hand): never a deck, a Plan
  or the opponent's hand.
- Cleared when a new turn begins. Not a game rule: no card text is interpreted, the players apply the effect by hand.
- UI: a column on the right listing active entries as large cards with arrows to their targets, a label chip, and an
  "End" button for the owner; a one-click "Activate" on any card in play starts an entry.

## Table model

- Zones per player: deck, scene deck, hand, Scene Area, Retirement, Adventure (3 slots), Plans (4, one per stage), Story
  cards and Main Character (fixed), plus two staging areas: **revealed** (public) and **looking** (private), and
  **removed** for tokens.
- Cards carry `tapped`, `faceDown`, attachments, `mods` (Inspiration/cost deltas with a duration and optional source),
  and free-form `markers`.
- Hidden information is removed server-side (`viewFor`): opponent hand, both decks, and **both players' Plans**
  (nobody may look at their own Plans). Events that put a card into a hidden zone are redacted for the opponent.
- The engine is a pure reducer: `apply(ctx, state, actor, action) -> { state, events, warnings }`, deterministic from a
  seed, so games can be replayed or reconnected from an action log, and undo is a snapshot pop.

## Contact helpers (assistive, not automatic)

- `boost`: flip one of your face-up Scenes, add the bonus to a character until the end of this Contact.
- `resolve_lane`: both sides have a character: totals are base + modifiers, higher wins, a tie retires both, a Farewell is
  announced for the loser. Only one side: choose `promote` or `intervene`. Neither: skipped.
- `promote`: refuses if the opponent has a Plan on the stage you'd enter (unless `force`), announces the Story card.
- `intervene`: takes the opponent's lowest Plan to their public staging area and says whether it has a Pre-plan.
  The player then sends it to Retirement (Pre-plan) or the hand (otherwise) with a normal `move`.

## Rulings (named, one line each in `src/rulings.ts`)

- R8 `firstTurnAddsScene` = true (changed in 1.1). Every turn adds a Scene, so on its first turn a player has two: the one
  set up and the one the turn added.
- Opening roll-off: `createGame` rolls a D20 for each player (ties reroll). The higher roller sends `choose_first`; until
  they do, nobody may keep or mulligan. Games saved before this have no `opening` and start as before.
- Contact window (`contactWindow`): the opponent may flip Scenes (boost) first; lanes wait for their `ready_contact`.
- Showing cards (`shown`, `reveal_hand`): hand cards the owner has shown stay visible to the opponent until they leave
  the hand. Undo of your own last move needs no consent; one that would also undo the opponent's does.
- Scenes never leave the Scene Deck and Scene Area (`scene-stays`, except to the revealed/looking trays). `draw_scene`
  turns the top Scene face up into the Scene Area by hand; `promote` without a `lane` moves the Main Character up a Story
  at any time (Plan block and Stage IV win still apply), which the table uses for hand promotion.
- Only the game's very first turn skips the draw; the second player draws normally (decided).
- R10 hand limit 10 is a warning, not a block.
