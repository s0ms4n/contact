import { expect, test } from '@playwright/test';
import {
  chooseFirstViaSocket,
  controlSocket,
  newPlayer,
  sendMessage,
  socketState,
  startGame,
  makeLegalDeck,
} from './helpers';

const banner = (page: import('@playwright/test').Page) =>
  page.getByRole('status').filter({ hasText: 'Connection lost' });

/** A signed-in player sitting alone at a fresh table, with the socket routed through a controller. */
async function hostAtTable(browser: import('@playwright/test').Browser) {
  const host = await newPlayer(browser, 'host');
  const ctl = await controlSocket(host.page);
  await host.page.goto('/play'); // a fresh page load opens the socket through the controller
  await host.page.getByRole('button', { name: 'Create a table' }).click();
  const code = (await host.page.getByTestId('table-code').textContent())!.trim();
  return { host, ctl, code };
}

test.describe('retry and recovery', () => {
  test('a dropped connection is retried by itself and the table comes back', async ({ browser }) => {
    const { host, ctl, code } = await hostAtTable(browser);
    const guest = await newPlayer(browser, 'guest');
    await guest.page.goto(`/join/${code}`);
    await expect(host.page.getByLabel(`Seat 2: ${guest.username}`)).toBeVisible();
    const before = ctl.opened;

    ctl.refuse = 2; // keep it down for ~1.5 s, long enough to be noticed (a blip under 1 s shows no banner)
    ctl.drop();
    await expect(banner(host.page)).toBeVisible(); // the player is told
    await expect(guest.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('Disconnected'); // and so is the opponent

    await expect(banner(host.page)).toHaveCount(0, { timeout: 10_000 }); // it reconnected on its own
    expect(ctl.opened).toBe(before + 3);
    await expect(host.page.getByTestId('table-code')).toHaveText(code); // same table, nothing re-done by hand
    await expect(host.page.getByLabel(`Seat 2: ${guest.username}`)).toBeVisible();
    await expect(guest.page.getByLabel(`Seat 1: ${host.username}`)).toContainText('Connected');
    await host.context.close();
    await guest.context.close();
  });

  test('retries back off: a server that keeps hanging up is not hammered, and the client recovers', async ({
    browser,
  }) => {
    const { host, ctl, code } = await hostAtTable(browser);
    const first = ctl.opened;
    ctl.refuse = 2; // the next two connections are accepted and closed at once
    const droppedAt = Date.now();
    ctl.drop();
    await expect(banner(host.page)).toBeVisible();

    await expect.poll(() => socketState(host.page).then((s) => s.status), { timeout: 15_000 }).toBe('open');
    await expect(host.page.getByTestId('table-code')).toHaveText(code);
    expect(ctl.opened).toBe(first + 3); // two refused attempts, then the one that worked

    const times = [droppedAt, ...ctl.openedAt.slice(first)];
    const gaps = times.slice(1).map((t, i) => t - times[i]!);
    // ~0.5 s, ~1 s, ~2 s (each with +-20% jitter): every wait is longer than the last
    expect(gaps[0]!).toBeGreaterThan(350);
    expect(gaps[1]!).toBeGreaterThan(gaps[0]!);
    expect(gaps[2]!).toBeGreaterThan(gaps[1]!);
    await host.context.close();
  });

  test('mid-game, a dropped player comes back to the same game and play continues', async ({ browser }) => {
    const g = await startGame(browser);
    const ctl = await controlSocket(g.host.page);
    await g.host.page.reload(); // reconnect through the controller; the game is restored from a snapshot
    await expect.poll(() => socketState(g.host.page).then((s) => s.gameStatus)).toBe('setup');
    const seq = (await socketState(g.host.page)).seq;
    expect(seq).not.toBeNull();

    ctl.drop();
    await expect
      .poll(() => socketState(g.guest.page).then((s) => s.table?.seats[g.hostSeat ?? 0]?.connected), {
        timeout: 5000,
      })
      .toBe(false);
    await expect.poll(() => socketState(g.host.page).then((s) => s.status), { timeout: 15_000 }).toBe('open');
    await expect
      .poll(() => socketState(g.guest.page).then((s) => s.table?.seats[g.hostSeat ?? 0]?.connected))
      .toBe(true);

    const after = await socketState(g.host.page);
    expect(after.table?.phase).toBe('playing');
    expect(after.seq).toBe(seq); // nothing was lost or repeated
    expect(after.gameStatus).toBe('setup');

    // and the game is still live for both: each keeps their opening hand, and play begins
    await chooseFirstViaSocket(g);
    await sendMessage(g.host.page, { t: 'game.action', action: { type: 'keep' } });
    await sendMessage(g.guest.page, { t: 'game.action', action: { type: 'keep' } });
    for (const p of [g.host.page, g.guest.page])
      await expect.poll(() => socketState(p).then((s) => s.gameStatus)).toBe('playing');
    await g.close();
  });

  test('a lost update is noticed, a resync is requested, and the screen catches up', async ({ browser }) => {
    const g = await startGame(browser);
    const ctl = await controlSocket(g.host.page);
    await g.host.page.reload();
    await expect.poll(() => socketState(g.host.page).then((s) => s.gameStatus)).toBe('setup');

    await chooseFirstViaSocket(g);
    let swallowed = false;
    ctl.keep = (m) => !(m.t === 'game.update' && !swallowed && (swallowed = true)); // lose exactly one update
    await sendMessage(g.guest.page, { t: 'game.action', action: { type: 'keep' } });
    await expect.poll(() => swallowed).toBe(true);
    const stale = (await socketState(g.host.page)).seq!;
    expect((await socketState(g.guest.page)).seq).toBe(stale + 1); // the guest is one ahead; the host never heard

    await sendMessage(g.host.page, { t: 'game.action', action: { type: 'keep' } }); // the next update arrives with a gap
    await expect.poll(() => ctl.sent.some((m) => m.t === 'sync')).toBe(true); // the host asked to be brought up to date
    await expect.poll(async () => (await socketState(g.host.page)).seq).toBe(stale + 2);
    expect((await socketState(g.host.page)).gameStatus).toBe('playing');
    expect((await socketState(g.guest.page)).seq).toBe(stale + 2);
    await g.close();
  });

  test('when the session has ended the client stops retrying and offers to sign in again', async ({
    browser,
  }) => {
    const { host, ctl } = await hostAtTable(browser);
    const before = ctl.opened;
    await host.context.clearCookies(); // as if the session expired or was revoked on the server
    ctl.drop();

    await expect.poll(() => socketState(host.page).then((s) => s.status), { timeout: 10_000 }).toBe('denied');
    await expect(host.page.getByText('Your session has ended.')).toBeVisible();
    await expect(host.page.getByRole('link', { name: 'Sign in again' })).toBeVisible();
    const opened = ctl.opened;
    expect(opened).toBe(before + 1); // one attempt, refused with 4401
    await host.page.waitForTimeout(3500);
    expect(ctl.opened).toBe(opened); // and no retry storm afterwards
    await host.context.close();
  });
});
