import { expect, test, type Page } from '@playwright/test';
import { advanceTo, cardEl, doAction, ensureInHand, menuItem, startAndKeep } from './helpers';

/** What the table's own copy of the game says about the viewer (and the opponent). */
const mine = (p: Page) =>
  p.evaluate(() => {
    const v = (window as any).__contact.socket.getState().game.view;
    const me = v.players[v.viewer];
    const opp = v.players[1 - v.viewer];
    return {
      viewer: v.viewer as number,
      active: v.turn.active as number,
      phase: v.turn.phase as string,
      hand: me.hand as string[],
      scenes: me.scenes as string[],
      sceneDeck: me.sceneDeck.length as number,
      mc: me.mainCharacter as string,
      stage: me.stage as number,
      stories: me.stories as string[],
      oppScenes: opp.scenes.length as number,
    };
  });

test.describe('simulator: the v1.1 table', () => {
  test('every first turn adds a Scene on top of the setup Scene, and clicking the Scene Deck draws one', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const first = await mine(a);
    expect(first.scenes).toHaveLength(2); // the one set up, and the one the turn added
    expect((await mine(b)).scenes).toHaveLength(1); // the other player has not had a turn yet
    const before = first.sceneDeck;
    await a
      .getByRole('button', { name: /^Scene Deck: / })
      .last()
      .click();
    await expect.poll(async () => (await mine(a)).scenes.length).toBe(3);
    expect((await mine(a)).sceneDeck).toBe(before - 1);
    await expect(a.getByTestId('my-scenes').locator('[data-cid]')).toHaveCount(3);
    // the other player sees it too, in the same area
    await expect(b.getByTestId('opp-scenes').locator('[data-cid]')).toHaveCount(3);
    await g.close();
  });

  test('Scenes can not leave the Scene zones, and the menu does not offer to', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const scene = (await mine(a)).scenes[0]!;
    expect(await doAction(a, { type: 'move', card: scene, to: { zone: 'hand' } })).toContain('scene-stays');
    expect(await doAction(a, { type: 'move', card: scene, to: { zone: 'retirement' } })).toContain(
      'scene-stays',
    );
    await g.close();
  });

  test('the Main Character promotes from its menu and steps along the Story track', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    await expect(a.getByTestId('my-mc')).toHaveAttribute('data-stage', '0');
    const mc = (await mine(a)).mc;
    await cardEl(a, mc).click();
    await expect(menuItem(a, /^Promote to Story I$/)).toBeVisible();
    await menuItem(a, /Promote, even past a Plan/).click();
    await expect(a.getByTestId('my-mc')).toHaveAttribute('data-stage', '1');
    const x1 = (await a.getByTestId('my-mc').boundingBox())!.x;
    await cardEl(a, mc).click();
    await expect(menuItem(a, /^Promote to Story II$/)).toBeVisible();
    await menuItem(a, /Promote, even past a Plan/).click();
    await expect(a.getByTestId('my-mc')).toHaveAttribute('data-stage', '2');
    await expect.poll(async () => (await a.getByTestId('my-mc').boundingBox())!.x).toBeGreaterThan(x1 + 40);
    // the other player watches the same move
    await expect(g.second.page.getByTestId('opp-mc')).toHaveAttribute('data-stage', '2');
    await g.close();
  });

  test('Plans lie sideways over their Story and Story and Scene areas are marked out', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    await expect(a.getByTestId('my-story')).toBeVisible();
    await expect(a.getByTestId('my-scenes-area')).toBeVisible();
    const plan = a.getByTestId('my-plan-1');
    const story = (await mine(a)).stories[0]!;
    const p = (await plan.boundingBox())!;
    const s = (await cardEl(a, story).boundingBox())!;
    expect(p.width).toBeGreaterThan(p.height); // lying down
    expect(p.y + p.height).toBeGreaterThan(s.y); // tucked over the top of the Story...
    expect(p.y + p.height).toBeLessThan(s.y + s.height * 0.4); // ...only slightly
    await g.close();
  });

  test('holding C while hovering a character adds and removes Inspiration', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const ch = await ensureInHand(a, 'character');
    expect(await doAction(a, { type: 'play', card: ch, slot: 0, force: true })).toBe('ok');
    await a.waitForTimeout(700); // let the card finish gliding into its slot before pointing at it
    const lane = a.getByTestId('lane-0');
    const printed = Number((await lane.innerText()).split('vs')[0]!.trim().replace('–', '0'));
    await cardEl(a, ch).hover();
    await a.keyboard.down('c');
    const controls = a.getByTestId('counter-controls');
    await expect(controls).toBeVisible();
    await controls.getByRole('button', { name: 'Add 1 Inspiration' }).click();
    await controls.getByRole('button', { name: 'Add 1 Inspiration' }).click();
    await expect(controls).toContainText('+2 Insp');
    await controls.getByRole('button', { name: 'Remove 1 Inspiration' }).click();
    await expect(controls).toContainText('+1 Insp');
    await a.keyboard.up('c');
    await expect(controls).toHaveCount(0);
    // it counts: the lane shows the new total, to both players
    await expect(lane).toContainText(`${printed + 1} vs`);
    await expect(g.second.page.getByTestId('lane-0')).toContainText(`vs ${printed + 1}`);
    await g.close();
  });

  test('hovering shows the card text in a bubble, above windows such as Retirement', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const { hand } = await mine(a);
    await cardEl(a, hand[0]!).hover();
    await expect(a.getByTestId('preview-text')).not.toBeEmpty();
    await a.mouse.move(5, 400);
    // retire two cards, browse Retirement, and hover one: the preview is above the window, not hidden by it
    await doAction(a, { type: 'move', card: hand[0]!, to: { zone: 'retirement' } });
    await a
      .getByRole('button', { name: /^Retired: / })
      .last()
      .click();
    await a.getByRole('menuitem', { name: 'Browse Retirement' }).click();
    const dialog = a.getByRole('dialog');
    await dialog.locator(`[data-cid="${hand[0]}"]`).first().hover();
    const preview = a.getByTestId('preview');
    await expect(preview).toBeVisible();
    // above the window's layer (z 50), so the card can be read in full
    expect(await preview.evaluate((el) => parseInt(getComputedStyle(el).zIndex))).toBeGreaterThan(50);
    await g.close();
  });

  test('the table has no moving background, and the Contact prompt stays clear of the lanes', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    await expect(a.locator('canvas')).toHaveCount(0);
    await advanceTo(g, 'first', 3);
    await a.getByRole('button', { name: /Go to Contact/ }).click();
    const prompt = (await b.getByTestId('contact-window').boundingBox())!;
    for (const lane of [0, 1, 2]) {
      const l = (await b.getByTestId(`lane-${lane}`).boundingBox())!;
      const overlaps = prompt.x < l.x + l.width && prompt.x + prompt.width > l.x;
      expect(overlaps, `the prompt must not cover lane ${lane + 1}`).toBe(false);
    }
    await g.close();
  });

  test('passing the turn over the hand limit asks which cards to discard', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const limit = 10;
    for (let i = 0; i < 8; i++) await doAction(a, { type: 'draw' });
    const hand = (await mine(a)).hand.length;
    expect(hand).toBeGreaterThan(limit);
    const excess = hand - limit;
    // turns 1 and 2 have no Contact, so the Main Phase leads straight to the End Phase
    await doAction(a, { type: 'next_phase' });
    await expect.poll(async () => (await mine(a)).phase).toBe('end');
    await a.getByRole('button', { name: 'Pass the turn' }).click();
    const dialog = a.getByRole('dialog');
    await expect(dialog.getByTestId('discard-text')).toContainText(`Choose ${excess}`);
    const confirm = dialog.getByRole('button', { name: /^Discard \d+ and pass the turn$/ });
    await expect(confirm).toBeDisabled();
    const picks = dialog.getByRole('button', { name: /^Discard / }).filter({ hasNotText: 'pass the turn' });
    for (let i = 0; i < excess; i++) await picks.nth(i).click();
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect.poll(async () => (await mine(a)).active).not.toBe((await mine(a)).viewer);
    expect((await mine(a)).hand.length).toBe(limit);
    await g.close();
  });

  test('the card size setting scales the cards, and survives a reload', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const mc = (await mine(a)).mc;
    const width = async () => (await cardEl(a, mc).boundingBox())!.width;
    const base = await width();
    await a.getByRole('button', { name: 'Table settings' }).click();
    await a.getByLabel('Card size').fill('1.3');
    await expect.poll(width).toBeGreaterThan(base * 1.2);
    await a.reload();
    await expect(a.getByTestId('board')).toBeVisible();
    await expect.poll(width).toBeGreaterThan(base * 1.2);
    await g.close();
  });

  test('a Story card shows as large as the other cards when hovered, and the resolution zone lists card text', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const { stories, hand } = await mine(a);
    await cardEl(a, hand[0]!).hover();
    const portrait = (await a.getByTestId('preview').locator('> div').first().boundingBox())!;
    await cardEl(a, stories[1]!).hover();
    const story = (await a.getByTestId('preview').locator('> div').first().boundingBox())!;
    expect(story.width).toBeGreaterThan(portrait.height * 0.85);
    await a.mouse.move(5, 400);
    await cardEl(a, stories[1]!).click();
    await menuItem(a, 'Show in the resolution zone').click();
    await expect(a.getByTestId('resolution-text').first()).not.toBeEmpty();
    await g.close();
  });

  test('the opponent gets a window to flip Scenes when Contact begins, before any lane is settled', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    await advanceTo(g, 'first', 3);
    await a.getByRole('button', { name: /Go to Contact/ }).click();
    await expect(b.getByTestId('contact-window')).toContainText('Your opponent has started Contact');
    await expect(a.getByTestId('contact-window')).toContainText('Your opponent is choosing');
    // the active player cannot settle anything yet, and cannot close the window for them
    expect(await doAction(a, { type: 'ready_contact' })).toContain('not-opponent');
    // the opponent flips a Scene meanwhile (a boost)
    const v = await mine(b);
    const scene = v.scenes[0]!;
    expect(await doAction(b, { type: 'boost', scene, target: v.mc, amount: 1 })).toBe('ok');
    await b.getByTestId('contact-ready').click();
    await expect(a.getByTestId('contact-window')).toHaveCount(0);
    await expect(b.getByTestId('contact-window')).toHaveCount(0);
    await expect(a.getByTestId('game-log')).toContainText('ready for Contact');
    await g.close();
  });

  test('a card can be shown to the opponent from its menu, and the whole hand with one button', async ({
    browser,
  }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const b = g.second.page;
    const hand = (await mine(a)).hand;
    await expect(b.getByTestId('opp-shown')).toHaveCount(0);
    await cardEl(a, hand[0]!).click();
    await menuItem(a, 'Show to your opponent').click();
    await expect(b.getByTestId('opp-shown')).toContainText('1 shown');
    await expect(a.getByTestId('shown-badge')).toHaveCount(1);
    await expect(b.getByTestId('opp-hand').locator(`[data-cid="${hand[0]}"]`)).toHaveCount(1);
    await a.getByTestId('reveal-hand').click();
    await expect(b.getByTestId('opp-shown')).toContainText(`${hand.length} shown`);
    await expect(a.getByTestId('reveal-hand')).toHaveText('Hide hand');
    await a.getByTestId('reveal-hand').click();
    await expect(b.getByTestId('opp-shown')).toHaveCount(0);
    await g.close();
  });

  test('the opponent’s hand hangs from the top of the table, and menus open quickly', async ({ browser }) => {
    const g = await startAndKeep(browser);
    const a = g.first.page;
    const board = (await a.getByTestId('board').boundingBox())!;
    const strip = (await a.getByTestId('opp-hand').boundingBox())!;
    const card = (await a.getByTestId('opp-hand').locator('div > div > div').first().boundingBox())!;
    expect(card.y).toBeLessThan(board.y); // the top of the cards is cut off by the edge of the table
    expect(card.y + card.height).toBeGreaterThan(strip.y + strip.height - 4); // and their lower edge ends in the strip
    await cardEl(a, (await mine(a)).hand[0]!).click();
    const ms = await a
      .getByRole('menu')
      .evaluate((el) => parseFloat(getComputedStyle(el).animationDuration) * 1000);
    expect(ms).toBeLessThanOrEqual(120);
    await g.close();
  });
});
