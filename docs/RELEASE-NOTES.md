# Contact 1.0.0

The first release. Contact is a self-hosted collection manager, deck builder and online simulator for the Kayou My Little
Pony trading card game.

## Run it

```sh
git clone https://github.com/RazorGold/contact.git && cd contact
docker compose up -d --build
```

Then open `http://localhost:3000` and register: the first account is the administrator. Published images
(`ghcr.io/razorgold/contact:1.0.0`, amd64 and arm64) can be used instead of building (the repository and images are private, so `docker login ghcr.io` with a token that can read packages first); see `docs/DEPLOY.md`.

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

- **Card art** is downloaded by your server, once, from PonyRec's image storage (about 70 minutes, 175 MB). The maintainers
  have asked PonyRec's owner for permission and have not had a reply. `ART_SYNC=off` turns downloading off.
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
