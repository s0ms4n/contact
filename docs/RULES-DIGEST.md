# Rules digest

Source: `mlp_translated_full.pdf` (8 pages of rules, translated). The raw text is in `rules-source.txt`.
Rule numbers below match the PDF. Each line is something the engine must enforce.

## Deck (102)
- Main 50 (Character/Event/Item), Scene 15, Story 4, Main Character 1. Max 4 per card number (foils merge, 102.1.1).
  Unlimited "Everyday" scenes (102.1.2). Stories share a main title, have different subtitles, and are ordered I-IV (102.1.3).

## Setup (103)
Shuffle and cut both decks. Main Character sits left of the Story Zone, stories in ascending order. Pick first
player. Draw 5. Put the top 4 main-deck cards face-down on the 4 stories (Plans). Flip 1 scene from the Scene Deck
face-up into the Scene Zone.

## Winning (104, 304.5, 402.2)
Main Character reaches Stage IV, or the opponent has to draw from an empty Main Deck. Simultaneous wins are a draw.

## Zones (301-308)
Main deck and scene deck are hidden. The Adventure Zone has 3 spaces per player (column-aligned), all public, and
characters can't move between spaces. The Story Zone holds the stories, the Main Character and face-down Plans;
**a Plan at a stage blocks the opponent from progressing to that stage** (304.4). New Plans go on the highest-numbered
stage that has no Plan (304.7). The Rest Zone is public. Hand: no limit during the turn, discard to 10 in the End Phase
(no triggers). The Resolution Zone is temporary.

## Turn (401-405)
- **Start**: untap everything, draw (skipped on the first turn), add the top Scene to the Scene Zone.
- **Main**: any order, any number of times: play a Character into an empty space (pay Harmony by tapping upright
  Scenes equal to cost), use an Event (then to Rest), attach an Item (one per Character, a new one replaces the old one,
  and it's discarded when the Character leaves), Activate (tap the Character).
- **Exchange** (skipped on the first two turns, see G1): per column, left to right:
  both have Characters -> Exchange; only the Turn Player has one -> choose Advance Story or Disrupt Plan; otherwise skip.
  - Exchange: Turn Player may flip face-up Scenes for Inspire, then the opponent may, then compare total Inspiration.
    Higher wins, a tie means both lose, and the loser goes to Rest (Farewell triggers).
  - Advance Story: allowed only if the opponent has no Plan at the *next* matching stage; the Main Character moves up one
    and the Story effect triggers.
  - Disrupt Plan: flip the opponent's Plan at the matching stage; resolve its Preplan effect if it has one;
    then it goes to Rest or returns to hand (per card).
- **End**: clear "until end of turn" effects, then discard down to 10.

## Effects (501-502)
Triggered (Entrance, Farewell, Preplan): mandatory unless stated. Simultaneous triggers: one owner chooses order; for
both players, the non-Turn Player's go first (501.1.1). Triggers caused mid-resolution wait until the current effect
finishes (501.1.2). Continuous effects update after the resolution ends (501.2.1). Activated: Main Phase, tapping the
Character, with a cost. Static rules effects change play legality. Do as much as possible; skip if nothing can resolve.
Card text beats the rules, and official Q&A beats card text (101.1).

## Gaps and ambiguities (the PDF doesn't say; I need a ruling or card text)
- **G1** "Skip Exchange during the first two turns": the first two turns of the *game* (one each) or of *each player*?
  Current reading: game turns 1 and 2.
- **G2** Advance Story wording: 404.6 says "matching story stage" while 304.4 says a Plan at "that same stage" blocks
  you. Which stage is checked, the one you're moving to or the one you're on? Current reading: the stage you are moving *to*.
- **G3** Does a column's Advance/Disrupt choice happen per Character (up to 3 per turn)? Current reading: yes.
- **G4** Can a Character that was just played take part in the Exchange (no summoning sickness mentioned)? Current
  reading: yes.
- **G5** A flipped Scene can't Inspire again (204), so each Scene gives one Inspire per game. Flipped Scenes still tap for Harmony.
- **G6** Can a tapped Scene be flipped for Inspire? The PDF doesn't forbid it. Current reading: yes, tapping and flipping are independent.
- **G7** The Scene Deck has 15 cards but one is placed in setup, plus one per turn, so the Scene Deck runs out around turn 15; no loss condition.
- **G8** Plan reveal when a Plan's Preplan effect needs a target or a choice from the opponent's side.
- **G9** Reshuffle: no Rest Zone recycling is described, so a deck-out ends the game.

Each gap becomes a configurable "ruling" in the engine (`rulings.ts`) so we can flip a reading in one place when a
clarification arrives.
