# Changelog

## Unreleased

- **Profile picture** in Settings: choose any card from the art library (your own cards first), drag and zoom to frame a
  character's face, and save; or upload a picture of your own and frame it the same way. It is shown in the top bar,
  the Players list and the lobby seats, and can be removed.
- **Server version** is shown in Settings (under About).

## 1.1.1

- The table has a plain dark purple background with a slight gradient; the moving background is not drawn there.
- The Contact prompt (the opponent's chance to flip Scenes) sits at the side of the table, so it no longer covers the
  Inspiration of the characters in the lanes.
- Hovering a card while browsing Retirement shows the full preview above the window.
- Hover previews have a text bubble under the card with its name, type and text, in a larger type size.
- Holding **C** over a character adds or removes **Inspiration** (shown in the lane totals and on the card, and it can go
  below zero) instead of a plain counter. The card menu's plain counters are unchanged.
- **Concede** forfeits the game and keeps you at the table, with the result and Rematch, instead of leaving at once.

## 1.1.0: simulator update

- **Opening roll.** The first thing at the table is a D20 for each player; the higher roller chooses who goes first.
- **Scenes** are only ever in the Scene Deck and the Scene Area. Click the Scene Deck to draw one. Every turn adds a
  Scene automatically, a player's first turn included (so two on turn 1: the setup Scene and the turn's).
- **Main Character** can be promoted from its menu, and it steps along the Story cards one at a time.
- **New board layout**: dotted Story and Scene areas, Stories lying on their side with their Plan lying across the top,
  slightly overlapping, until revealed. Cards are a little larger; hovering a Story shows it as large as other cards.
- **Hand limit**: passing the turn with more than 10 cards asks which to discard.
- **Counters**: hold **C** and hover one of your cards to add (click) or remove (Shift-click, right-click) counters.
- Cards **glide** when drawn, played or promoted, and Scenes and Plans turn over when flipped.
- **Sound** cues for turn changes, promotions (rising with each Stage), the win and the opening roll, all quiet.
- **Table settings** (top right): card size, sound on/off, volume. Both are remembered.
- **Contact window.** When Contact begins, the opponent gets a panel to flip Scenes for Inspiration; the lanes can only be
  settled once they press **Ready**. It is skipped when they have no Scene face up.
- **Show cards.** A hand card's menu has **Show to your opponent**, and a **Reveal hand** button sits by your hand. Shown
  cards are face up in the opponent's hand strip until they leave your hand or you hide them.
- **Undo** of your own last move is immediate; it only asks the opponent when they have moved since (it would undo theirs).
- Cards in the resolution zone are larger; menus open faster; the opponent's hand hangs from the top
  edge of the table instead of being cut off at the play area.
- The resolution zone shows each card's text. Items and tokens on a character are much easier to click.

## 1.0.4

- **Shared collections need no account.** A public collection opens from its `/collection/<username>` link for people who
  are not signed in; private ones still look like a missing page.
- **Forgotten passwords.** Administrators get an **Accounts** page to reset someone's password. It gives a temporary
  password, signs the account out everywhere, and the person must choose a new password on first sign-in. Everyone can
  also change their password in Settings (this signs their other devices out). Adds a small database migration.
- **Rarity sort** now follows the booster pull-rate order: C, U and SPR (equal), ER, SR, CR, GR, RR, then the Shining
  ※ER, ※GR, ※SPR, ※CR, ※RR. Tokens and promos sort below Common. The order lives in `packages/shared` and is used by the
  card browser and the API.
- **Deck builder cost curve** draws its bars again (they had collapsed to a sliver).

## 1.0.3

- Collections (yours and other players') open sorted **Owned first**, then by number. Your own list keeps its order while you add cards.
- A **Rules** link in the top bar and the table help opens PonyRec's ruleset (https://ponyrec.net/rules) in a new tab.

## 1.0.2

- Card tiles show each card's rarity. Choosing the Rarity sort starts with the rarest first, and tokens and promos sort below Common.

## 1.0.1

- **Foil** now covers the whole card, softer over the name and text so words stay readable.
- **Story cards** are drawn landscape, as printed, in the card list, collection, deck builder, Story picker and at the table.
- **Rarity sort** orders by rarity strength (Shining printings grouped after their plain rarity); the API's `sort=rarity` too.
- **Players** page (`/players`): find other players with shared collections and open them. Collections are shared by default.
- **Card size** slider in Settings for the card list, collection and deck builder.
- **Tokens** button at the table: pick any token (Treat, Presents) and click one of your characters to put it on.
- Compose default host port is now 8420.

## 1.0.0

First release: card browser with rarity-based foil, collections, deck builder with live legality checks, lobby and online
1v1 simulator (hands, zones, Contact lanes, boosts, modifiers, tokens, resolution zone, pings and arrows, log, chat, undo
with consent, reconnect, restart-safe games), player mats and sleeves, single-container Docker image and compose file with
Postgres. See `docs/RELEASE-NOTES.md`.
