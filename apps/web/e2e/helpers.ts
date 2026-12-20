import { crc32, deflateSync } from 'node:zlib';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export const PASSWORD = 'correct-horse-battery';

/** Fails a test if the page throws or logs a console error (a quiet way to catch broken renders). */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // art for cards that are not cached yet answers 404 on purpose; that is not an app error
    if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text()))
      errors.push(`console: ${m.text()}`);
  });
  return errors;
}

export async function register(page: Page, username: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).last().click();
  await expect(page).toHaveURL(/\/cards$/);
}

export const tiles = (page: Page) => page.locator('div.group > button');
export const countText = (page: Page) =>
  page
    .locator('[aria-live=polite]')
    .filter({ hasText: /cards?$/ })
    .first();
export async function count(page: Page): Promise<number> {
  const t = (await countText(page).textContent()) ?? '';
  return Number(t.replace(/[^\d]/g, ''));
}
export const search = async (page: Page, q: string) => {
  await page.getByLabel('Search cards').fill(q);
  await page.waitForTimeout(250); // the list re-filters on a deferred value
};

/** The filter panel is collapsed by default; open it (and leave it open) before using its controls. */
export async function openFilters(page: Page) {
  const b = page.getByRole('button', { name: /^Filters/ });
  if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
}
export async function setEffects(page: Page, label: 'Holo cards' | 'Motion background', on: boolean) {
  await page.getByRole('button', { name: /Effects/ }).click();
  await page.getByRole('switch', { name: new RegExp(label) }).setChecked(on, { force: true });
  await page.keyboard.press('Escape');
}

let seq = 0;
/** Registers a brand-new user with a unique name, so a test never depends on another test's data. */
export async function freshUser(page: Page, prefix: string) {
  const name = `${prefix}-${Date.now().toString(36)}${seq++}`;
  await register(page, name);
  return name;
}

export async function signOut(page: Page) {
  await page
    .locator('header')
    .getByRole('button')
    .filter({ hasText: /^[A-Za-z0-9_-]/ })
    .last()
    .click();
  await page.getByRole('button', { name: 'Sign out' }).click();
}

export interface LegalDeck {
  mainCharacter: string;
  main: string[];
  scene: string[];
  story: string[];
}

/** A legal deck built from the live card list, so tests do not depend on particular cards. */
export async function legalDeckList(page: Page): Promise<LegalDeck> {
  const first = await (await page.request.get('/api/cards?limit=500&offset=0')).json();
  const all: any[] = [...first.cards];
  for (let o = 500; o < first.total; o += 500)
    all.push(...(await (await page.request.get(`/api/cards?limit=500&offset=${o}`)).json()).cards);
  const ok = all.filter((c) => c.status === 'released' && !c.variant);
  const pick = (type: string, size: number, perCard = 4) => {
    const out: string[] = [];
    const seen = new Map<string, number>();
    for (const c of ok.filter((x) => x.type === type)) {
      const k = seen.get(c.copyKey) ?? 0;
      if (k >= perCard || out.length >= size) continue;
      seen.set(c.copyKey, k + 1);
      out.push(c.number);
    }
    return out;
  };
  const main = [...pick('character', 40), ...pick('event', 10)];
  while (main.length < 50) main.push(...pick('item', 50 - main.length));
  const stories = ok.filter((c) => c.type === 'story');
  const title = stories[0].storyTitle;
  const story = [1, 2, 3, 4].map(
    (st) => stories.find((c) => c.storyTitle === title && c.stage === st)!.number,
  );
  return {
    mainCharacter: ok.find((c) => c.type === 'main_character').number,
    main: main.slice(0, 50),
    scene: pick('scene', 15),
    story,
  };
}

/** Saves a legal deck to the signed-in user's account and returns its id. */
export async function makeLegalDeck(page: Page, name: string, list?: LegalDeck) {
  const r = await page.request.post('/api/decks', {
    data: { name, list: list ?? (await legalDeckList(page)) },
  });
  expect(r.ok()).toBe(true);
  return (await r.json()).id as string;
}

/** A page that has joined as a brand-new user, in its own browser context. */
export async function newPlayer(browser: Browser, prefix: string) {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    try {
      localStorage.setItem('contact.debug', '1');
    } catch {
      /* opaque origins such as about:blank have no storage */
    }
  });
  const page = await context.newPage();
  const username = await freshUser(page, prefix);
  return { context, page, username };
}

type Frame = string | Buffer;
/**
 * Sits between a page and its game WebSocket so a test can misbehave on purpose: drop the connection, close new
 * connections as soon as they open (a server that accepts and then hangs up), or lose chosen server messages.
 */
export async function controlSocket(page: Page) {
  const ctl = {
    opened: 0,
    openedAt: [] as number[],
    /** Everything the page sent, parsed. */
    sent: [] as any[],
    /** Close the next n connections immediately. */
    refuse: 0,
    /** Return false to swallow a server message before the page sees it. */
    keep: null as null | ((msg: any) => boolean),
    current: null as null | { page: { close(o?: { code?: number; reason?: string }): void } },
    /** Cut the live connection, as a network failure would. */
    drop() {
      ctl.current?.page.close({ code: 1001, reason: 'test: connection dropped' });
    },
  };
  await page.routeWebSocket(/\/ws$/, (ws) => {
    ctl.opened++;
    ctl.openedAt.push(Date.now());
    if (ctl.refuse > 0) {
      ctl.refuse--;
      ws.close({ code: 1013, reason: 'test: try again later' });
      return;
    }
    const server = ws.connectToServer();
    ctl.current = { page: ws };
    ws.onMessage((m: Frame) => {
      try {
        ctl.sent.push(JSON.parse(String(m)));
      } catch {
        /* not JSON */
      }
      server.send(m);
    });
    ws.onClose(() => server.close());
    server.onMessage((m: Frame) => {
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(String(m));
      } catch {
        /* not JSON: pass it on */
      }
      if (ctl.keep && parsed && !ctl.keep(parsed)) return;
      ws.send(m);
    });
    server.onClose((code, reason) => ws.close({ code: code ?? 1000, reason }));
  });
  return ctl;
}

export const socketState = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__contact.socket.getState();
    return {
      status: s.status as string,
      table: s.table as null | {
        code: string;
        phase: string;
        you: 0 | 1;
        seats: ({ username: string; connected: boolean; ready: boolean; deckName: string | null } | null)[];
      },
      seq: (s.game?.seq ?? null) as number | null,
      gameStatus: (s.game?.view?.status ?? null) as string | null,
    };
  });

export const sendMessage = (page: Page, msg: unknown) =>
  page.evaluate((m) => (window as any).__contact.socket.getState().send(m), msg);

/** Two new users at one table with legal decks, both Ready: the game has started. */
export async function startGame(browser: Browser) {
  const host = await newPlayer(browser, 'host');
  const guest = await newPlayer(browser, 'guest');
  const hostDeck = await makeLegalDeck(host.page, 'Host deck');
  const guestDeck = await makeLegalDeck(guest.page, 'Guest deck');
  await host.page.goto('/play');
  await host.page.getByRole('button', { name: 'Create a table' }).click();
  const code = (await host.page.getByTestId('table-code').textContent())!.trim();
  await guest.page.goto('/play');
  await guest.page.getByLabel('Table code').fill(code);
  await guest.page.getByRole('button', { name: 'Join', exact: true }).click();
  for (const [p, deck] of [
    [host.page, hostDeck],
    [guest.page, guestDeck],
  ] as const) {
    await p.getByLabel('Your deck').selectOption(deck);
    await p.getByRole('button', { name: 'Ready', exact: true }).click();
  }
  await expect(host.page).toHaveURL(/\/table$/);
  await expect(guest.page).toHaveURL(/\/table$/);
  return {
    hostSeat: 0 as const,
    host,
    guest,
    code,
    async close() {
      await host.context.close();
      await guest.context.close();
    },
  };
}

let typeCache: Map<string, string> | null = null;
/** Card number -> type ("character", "event"...), loaded once. */
export async function cardTypes(page: Page) {
  if (typeCache) return typeCache;
  const first = await (await page.request.get('/api/cards?limit=500&offset=0')).json();
  const all: any[] = [...first.cards];
  for (let o = 500; o < first.total; o += 500)
    all.push(...(await (await page.request.get(`/api/cards?limit=500&offset=${o}`)).json()).cards);
  return (typeCache = new Map(all.map((c) => [c.number as string, c.type as string])));
}

/** What this player's client currently knows about the game (ids are the engine's card ids). */
export const gameView = (page: Page) =>
  page.evaluate(() => {
    const v = (window as any).__contact.socket.getState().game?.view;
    if (!v) return null;
    const me = v.players[v.viewer];
    const opp = v.players[1 - v.viewer];
    return {
      viewer: v.viewer as 0 | 1,
      status: v.status as string,
      turn: v.turn as { n: number; active: 0 | 1; phase: string },
      hand: me.hand as string[],
      oppHand: opp.hand as string[],
      adventure: me.adventure as (string | null)[],
      oppAdventure: opp.adventure as (string | null)[],
      retirement: me.retirement as string[],
      known: Object.keys(v.cards) as string[],
      number: Object.fromEntries(Object.values(v.cards).map((c: any) => [c.id, c.number])) as Record<
        string,
        string
      >,
      tapped: Object.fromEntries(Object.values(v.cards).map((c: any) => [c.id, c.tapped])) as Record<
        string,
        boolean
      >,
      resolving: v.resolving as { id: string; card: string; targets: string[] }[],
    };
  });

/**
 * The opening D20 roll: whoever rolled higher gets two buttons. This clicks "I'll go first" for them, so the game goes
 * on to the mulligan step. (Which player that is depends on the dice, so it checks both pages.)
 */
export async function chooseFirst(g: { host: { page: Page }; guest: { page: Page } }) {
  const pages = [g.host.page, g.guest.page];
  const btn = (p: Page) => p.getByRole('button', { name: /^I.ll go first$/ });
  await expect
    .poll(async () => (await Promise.all(pages.map((p) => btn(p).count()))).some((n) => n > 0), {
      timeout: 15_000,
    })
    .toBe(true);
  for (const p of pages) if (await btn(p).count()) return void (await btn(p).click());
}

/** Same, straight over the socket, for tests that drive the game without the screen. */
export async function chooseFirstViaSocket(g: { host: { page: Page }; guest: { page: Page } }) {
  for (const page of [g.host.page, g.guest.page]) {
    const mine = await page.evaluate(() => {
      const v = (window as any).__contact.socket.getState().game?.view;
      return v?.opening && !v.opening.chosen && v.opening.chooser === v.viewer ? (v.viewer as 0 | 1) : null;
    });
    if (mine !== null) {
      await sendMessage(page, { t: 'game.action', action: { type: 'choose_first', first: mine } });
      // wait until both screens have heard, so a test that then drops an update drops the one it means to
      for (const p of [g.host.page, g.guest.page])
        await expect
          .poll(() =>
            p.evaluate(() => (window as any).__contact.socket.getState().game?.view.opening?.chosen === true),
          )
          .toBe(true);
      return;
    }
  }
}

/** Both players keep their opening hands. Returns who moves first and who does not. */
export async function startAndKeep(browser: Browser) {
  const g = await startGame(browser);
  await chooseFirst(g);
  for (const p of [g.host.page, g.guest.page]) await p.getByRole('button', { name: 'Keep' }).click();
  for (const p of [g.host.page, g.guest.page]) await expect(p.getByTestId('board')).toBeVisible();
  const hostFirst = (await gameView(g.host.page))!.turn.active === (await gameView(g.host.page))!.viewer;
  const first = hostFirst ? g.host : g.guest;
  const second = hostFirst ? g.guest : g.host;
  return { ...g, first, second };
}

/** The id of a card of the given type in this player's hand, or null. */
export async function handCardOfType(page: Page, type: string) {
  const v = (await gameView(page))!;
  const types = await cardTypes(page);
  return v.hand.find((id) => types.get(v.number[id]!) === type) ?? null;
}

export const cardEl = (page: Page, id: string) => page.locator(`[data-cid="${id}"]`).first();
export const menuItem = (page: Page, name: string | RegExp) => page.getByRole('menuitem', { name });

/** Sends a game action straight through the page's socket and waits for the server's answer. */
export const doAction = (page: Page, action: unknown) =>
  page.evaluate(
    (a) =>
      (window as any).__contact.socket
        .getState()
        .act(a)
        .then(
          () => 'ok',
          (e: Error) => e.message,
        ),
    action,
  );

/** Draws until the player holds a card of this type (a normal deck is mostly characters, so this is quick). */
export async function ensureInHand(page: Page, type: string) {
  for (let i = 0; i < 12; i++) {
    const id = await handCardOfType(page, type);
    if (id) return id;
    await doAction(page, { type: 'draw' });
    await expect.poll(async () => (await gameView(page))!.hand.length).toBeGreaterThan(0);
  }
  throw new Error(`no ${type} found in 12 draws`);
}

/** Plays the turn forward (no Contact on turns 1 and 2) until `who` is the active player in the Main Phase of turn `n`. */
export async function advanceTo(
  g: { first: { page: Page }; second: { page: Page } },
  who: 'first' | 'second',
  n: number,
) {
  for (let guard = 0; guard < 20; guard++) {
    const v = (await gameView(g.first.page))!;
    const activeIsFirst = v.turn.active === v.viewer;
    const target = who === 'first';
    if (v.turn.n === n && activeIsFirst === target && v.turn.phase === 'main') return;
    const active = activeIsFirst ? g.first.page : g.second.page;
    const before = JSON.stringify(v.turn);
    await doAction(active, { type: 'next_phase' });
    await expect.poll(async () => JSON.stringify((await gameView(g.first.page))!.turn)).not.toBe(before);
  }
  throw new Error('could not reach the requested turn');
}

/** A valid solid-colour PNG, built here so tests do not depend on a binary file. */
export function makePng(w = 8, h = 8, rgb: [number, number, number] = [200, 60, 120]) {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
