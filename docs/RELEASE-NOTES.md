# Contact 1.1.2

Contact is a self-hosted collection manager, deck builder and online simulator for the Kayou My Little
Pony trading card game.

## Run it

```sh
docker compose up -d
```

(with `docker-compose.yml` from this repository; it pulls `ghcr.io/s0ms4n/contact`)

Then open `http://localhost:8420` and register: the first account is the administrator. The image (`ghcr.io/s0ms4n/contact`, amd64 and arm64; `latest` or the pinned `1.0.0`) is pulled automatically; see
`docs/DEPLOY.md`.

## New in 1.1.2

Profile pictures: frame any card's art (or a picture of your own) in Settings, and it shows next to your name. Settings
also shows the server version. See `CHANGELOG.md`. There is no database migration.

## New in 1.1.1

Simulator polish: a plain table background, the Contact prompt moved out of the way of the lanes, hover previews with a
readable text bubble (also above the Retirement window), C-key Inspiration counters, and Concede that keeps you at the
table. See `CHANGELOG.md`. There is no database migration.

## New in 1.1.0

A bigger simulator update: an opening D20 roll for first turn, a redesigned board (Story and Scene areas, Plans lying
over their Stories, the Main Character stepping along the Stories), a Contact window for the opponent's Scenes, showing
cards from your hand, hand-limit discards, counters (hold C), animations, sound and a table settings menu. Undoing your
own last move no longer needs permission. See `CHANGELOG.md`. There is no database migration.

## New in 1.0.4

Shared collections open without an account, administrators can reset forgotten passwords (the person must then choose
a new one), the rarity sort follows the booster pull-rate order, and the deck builder's cost curve draws again. See
`CHANGELOG.md`.

## New in 1.0.3

Collections open with owned cards first, and a Rules link points to PonyRec's ruleset. See `CHANGELOG.md`.

## New in 1.0.2

Card tiles show their rarity, and the Rarity sort starts rarest first. See `CHANGELOG.md`.

## New in 1.0.1

Foil across the whole card, landscape Story cards everywhere, a working rarity sort, a Players page for finding shared
collections, a card size setting, and a Tokens button at the table. The compose file now uses host port 8420 by default.
See `CHANGELOG.md`.

## What is in it

- **Cards**: browse and search all 1,355 cards, with rarity-based foil shimmer (plain spells and items have none; characters
  a little; very rare cards a lot) that keeps text and art readable.
- **Collections**: normal and foil counts, progress per set, import and export, optional public profile.
- **Decks**: live legality checks, Story picker, cost curve, missing-card reminders, autosave, text import and export.
- **Simulator**: lobby with codes and invite links, a full 1v1 table (hands, Adventure Area, Scenes, Plans, Story, piles,
  Retirement browser, private looks and reveals, Contact lanes, Promote and Intervene, Ins Boosts, modifiers, counters,
  tokens), a resolution zone, pings and arrows, log, chat, consent-based undo, concede and rematch.
- **Reliability**: automatic reconnect with backoff, games survive a server restart, hidden information never leaves the
  server.
- **Table look**: your own play mat, deck sleeve and Scene sleeve, set in Settings and shown to your opponent.

## Know before you run it

- **Card art** is downloaded by your server, once, from the image host in the card data (about 70 minutes, 175 MB), with the
  host operator's agreement. The images are not part of this project and are cached only on your server. `ART_SYNC=off`
  turns downloading off.
- The simulator does not run card effects for you; you play them by hand, as at a real table. It checks the mechanical
  steps and warns about out-of-turn or unaffordable plays, with a manual override.
- Rules come from the English Comprehensive Regulation; a few card interactions are left to the players by design.
- The game table is laid out for tablets and desktops (about 1000 px wide or more). The rest of the app works on phones.
- Shuffles use a simple seeded generator and dice rolls share it. A determined player who reads the code could work out the
  order of their own face-down Plans and deck. That is fine among friends and not for tournaments; a stronger generator is
  planned.
- Card data is a community compilation under CC BY-SA 4.0 and may contain mistakes. Please report them.

## Tested with

Unit tests for every package, a fuzz test that plays thousands of random games checking card conservation and hidden
information, and Playwright browser tests with two real players (lobby, full games, Contact, undo, reconnects, mats and
sleeves). The same browser suite was run against the production build on Postgres.
