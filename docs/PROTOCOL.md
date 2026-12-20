# Table protocol (WebSocket) and deck API

Types and validation live in `packages/shared/src/protocol.ts`; the server is `apps/server/src/{ws,tables}.ts`.
One endpoint, `GET /ws`, authenticated by the same session cookie as the REST API. JSON messages, 64 KB max.

## Connecting

1. Server sends `hello`, then `table.state` (`table: null` if you aren't seated). If you are in a game it also sends
   `game.snapshot`. **Reconnecting is the same as connecting**: you land back in your game, and the other player sees
   `presence`.
2. A user may have several sockets (tabs); all get every message. A user can sit at one table at a time.
3. Messages from one connection are handled strictly in order, so send `table.deck` then `table.ready` back to back.
4. Bursts up to 60 messages, then 40 per second; the server answers `rate-limited` and eventually closes with 4429.
   The server pings every 25 s. Unauthenticated sockets close with 4401.

## Lobby

| Client sends          | Effect                                                                                                                                      |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `table.create`        | new table with a 5-character code; you take seat 0                                                                                          |
| `table.join {code}`   | take seat 1 (`no-such-table`, `table-full`, `table-started`, `already-seated` if you hold another table; your own code just re-sends state) |
| `table.deck {deckId}` | choose one of your saved decks; must be legal (`deck-invalid` carries `issues`)                                                             |
| `table.ready {ready}` | when both seats are ready the game starts and each side gets `game.snapshot`                                                                |
| `table.leave`         | leave (concedes a running game)                                                                                                             |
| `table.rematch`       | after a game ends, return both seats to the lobby                                                                                           |

`table.state` carries `{ code, phase: lobby|playing|over, seats: [{username, deckName, ready, connected}|null ×2], you }`
and is re-sent on every change, including connection changes.

## Playing

- `game.snapshot {seq, view, chat, undo}`: full state for you (see "What a view contains"). Sent at start, on reconnect,
  on `sync`, and after an accepted undo.
- `game.action {action, reqId?}` -> everyone gets `game.update {seq, by, events, view, reqId?}`. `events` are redacted
  for each recipient (you see which card you drew, they see that you drew). `warnings` (rule mismatches such as "not your
  turn") go only to the actor. Failures come back to the sender only as `error {code, message, reqId}`; nothing changes.
- `ping` and `arrow` actions are **fx**: broadcast as `game.fx {by, events}`, not part of the state, never logged, don't
  advance `seq`. Everything else is logged and can be undone.
- Undo: `game.undo` -> when the opponent has moved since, they get `undo.pending {by, steps}` (steps includes any actions they took since) and
  answers `game.undo.respond {accept}`. Accepted: `undo.done` then a fresh `game.snapshot` for both. Ignored for 30 s:
  declined. Setup choices (mulligan/keep) can't be undone, and only the last 60 actions are kept.
- **Resolution zone**: `view.resolving` lists the active effects (`{id, card, by, label, targets}`); the three
  `resolve_*` actions change it and everyone gets the usual `game.update` with a `resolve` event
  (`data.update` / `data.ended` tell the UI whether to animate in, update targets or fade out). A card shown from a hand is
  added to `view.cards` for the opponent while it is shown, and removed again when the entry ends.
- `chat {text}` -> `chat {message}` to both; the last 100 messages arrive with each snapshot.
- Opening: `view.opening {rolls, chooser, chosen, rerolls}`. The `chooser` (higher D20) sends `choose_first {first}`;
  only then can `keep`/`mulligan` start the game. Errors: `not-chooser`, `already-chosen`. Also new: `draw_scene {}`
  and an optional `lane` on `promote`.
- Contact window: entering Contact sets `view.contactWindow` unless the opponent has no Scene face up. While set,
  `resolve_lane`, `promote` with a `lane` and `intervene` fail with `contact-window`; the non-active player sends
  `ready_contact` to close it (`not-opponent`, `no-window` otherwise). Events `window` (`text` open/closed).
- Showing cards: `reveal_hand {cards?, hide?}` adds hand cards to `view.shown` (all of the hand when no `cards`); shown
  cards appear by id in the opponent's `hand`. A card leaves `shown` when it leaves the hand.
- Markers: `marker {card, key, delta}`; the `inspiration` marker adds to the card's Inspiration (it may be negative, -99 to 99), other keys are plain counters (0 to 99).
- Undo: a request that would only undo the requester's own last action is applied at once (`undo.done` and a snapshot);
  otherwise `undo.pending` goes to the opponent as before.
- Phases of the engine: `setup` (everyone must `choose_first`, then `keep` or `mulligan`), `playing`, `over` (`winner`, `reason`).

## What a view contains

`GameView` = the engine state with secrets removed for _you_. Hidden zones are arrays of `'?'` (so the UI can draw card
backs and counts): both decks, the opponent's hand and look-ahead, and **everyone's Plans, including your own**. The
`cards` map only contains cards you may see, so identity cannot leak by id. `view.viewer` is your seat. Use the shared
card definitions (`GET /api/cards`) to turn `card.number` into names, art and text.

## UI hooks the engine gives you

- `events[]` is an animation script: `resolve {data.entry, data.label}`, `move {from,to}`, `tap`, `flip`, `play`, `mod`, `marker`, `attach`, `boost`,
  `contact {totals, loser}`, `promote`, `intervene {hasPreplan}`, `presents`, `roll`, `over`, plus fx `ping`/`arrow`.
- `card.mods[]` are badges (Inspiration/cost deltas with `until` and a `label`), `card.markers` are counters,
  `attachedTo` links Items/Presents/Treats to a character, `tapped`/`faceDown` drive card orientation.
- `turn {n, active, phase}` and `lanesDone` drive the phase bar and Contact lane highlighting.
- Card art: `GET /api/art/:number?size=thumb|full` (404 until cached; show the placeholder).

## Decks (REST, session cookie)

`GET /api/decks`, `POST /api/decks`, `PUT /api/decks/:id`, `DELETE /api/decks/:id`. Body `{ name, list: {mainCharacter,
main[], scene[], story[]} }`. Drafts can be saved; each deck in a response has `valid` and `issues[]` (same checks as the
engine's `validateDeck`), and only valid decks can be taken to a table.

## Who may be named

An action may only name cards you own or can see. Naming a card in your opponent's hand, deck, Plans or private look is refused
with `hidden-card` (a card shown in the resolution zone counts as visible). In a view, resolution targets you cannot see
appear as `'?'`.

## Appearance (REST, session cookie)

`PUT /api/me/appearance/{mat|sleeve|scene|avatar}` (raw PNG, JPEG or WebP body), `DELETE` the same path, and
`GET /api/users/:username/appearance` for `{mat, sleeve, scene, avatar}` version numbers (or null).
`GET /api/users/:username/appearance/:kind?v=<version>` returns the image. The `avatar` is a 256 x 256 profile picture
(at most 200 KB), framed in the browser. `GET /api/version` (signed in) returns `{version}` of the server.

## Persistence

Each started game is stored as `{seed, seats+deck snapshots, action log}` and rebuilt by replaying the log on server
start, so a restart mid-game costs nothing. Writes are debounced (400 ms) and flushed on shutdown.
