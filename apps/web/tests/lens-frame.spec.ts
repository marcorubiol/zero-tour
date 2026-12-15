import { test, expect, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * E2E: THE FRAME OF ADR-349 § 1 (Bloque 1), READ ONLY. Every POST, PATCH,
 * PUT and DELETE to `/api/` is refused before it leaves the browser.
 *
 *   - on a desktop the sections live in the rail (Hoy · Planificador ·
 *     Proyectos · Equipo · Conversaciones · Cuentas): one box, at the same
 *     x and width on every lens, view, record and Settings (and the same y
 *     wherever the pulse is drawn, which Settings leaves out);
 *   - you (the account menu) live at the rail's foot with your name, its
 *     menu up; the top bar is clean (the field, the «+», calm, the theme);
 *   - off a section none is marked; Equipo and Conversaciones are told apart;
 *   - on a phone (390): one row at the top (what you see · search · + · you)
 *     and ONE bar at the foot (Hoy · Planificador · Proyectos · Oficina),
 *     Oficina marked on its rooms, and the end of the page clears the bar.
 *
 * Fixture: the `playwright` space (never `muk-cia`). A record that is not
 * there skips its own check, not the file.
 */

async function readOnly(page: Page) {
  await page.route('**/api/**', (route) => {
    const method = route.request().method();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return route.continue();
    return route.abort();
  });
}

const SCOPE = '?scope=s:playwright';

function sections(page: Page) {
  return page.getByRole('navigation', { name: 'Sections', exact: true });
}

/** The switcher's box once the page has settled and the type has loaded. */
async function boxOf(page: Page, path: string) {
  await page.goto(path);
  // Settings is not a lens or a record and declares no `aria-busy`, so
  // `waitForLoaded` would wait for a signal it never gives (red on its first
  // run against production, 2026-10-20). There the page has settled when its
  // section heading is drawn.
  if (path.includes('/settings')) {
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  } else {
    await waitForLoaded(page);
  }
  await page.evaluate(() => document.fonts.ready);
  const box = await sections(page).boundingBox();
  expect(box, `the sections are drawn on ${path}`).not.toBeNull();
  return box!;
}

/** A performance of the fixture space, by its page; null when there is none. */
async function aRecord(page: Page): Promise<string | null> {
  return page.evaluate(async () => {
    const r = await fetch('/api/performances?status=any&from=2000-01-01&to=2100-12-31&limit=50');
    const j = (await r.json()) as { items?: { slug: string | null; project?: { workspace_id?: string } | null }[] };
    const ws = (await (await fetch('/api/workspaces')).json()) as { items: { id: string; slug: string }[] };
    const space = ws.items.find((w) => w.slug === 'playwright');
    const row = (j.items ?? []).find((p) => p.slug && p.project?.workspace_id === space?.id);
    return row ? `/app/playwright/performance/${row.slug}` : null;
  });
}

test.describe('the frame (ADR-349 § 1)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  test('the rail: one box of sections, in the same place on every lens, view and record', async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await readOnly(page);

    const first = await boxOf(page, `/app/today${SCOPE}`);
    await expect(sections(page).getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
    // In the rail, on the page's left.
    await expect(page.locator('#shell-rail').getByTestId('lens-nav')).toHaveCount(1);
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    expect(first.x + first.width).toBeLessThan(vw / 4);
    // Its six sections, in their order, for a producer of the fixture.
    const words = await sections(page).locator('a:not([aria-hidden="true"]) .snav__word').allTextContents();
    expect(words.slice(0, 4)).toEqual(['Today', 'Planner', 'Projects', 'Team']);

    const paths = [
      `/app/planner${SCOPE}`,
      `/app/planner${SCOPE}&view=day`,
      `/app/planner${SCOPE}&view=agenda`,
      `/app/planner${SCOPE}&view=month`,
      `/app/planner${SCOPE}&view=board`,
      `/app/conversations${SCOPE}`,
      `/app/books${SCOPE}`,
      `/app/projects${SCOPE}`,
      '/app/playwright/settings',
    ];
    const record = await aRecord(page);
    if (record) paths.push(record);

    for (const path of paths) {
      const box = await boxOf(page, path);
      expect.soft(box.x, `x on ${path}`).toBeCloseTo(first.x, 1);
      expect.soft(box.width, `width on ${path}`).toBeCloseTo(first.width, 1);
      // Settings draws no pulse: the sections sit higher there, by design.
      if (!path.includes('/settings')) expect.soft(box.y, `y on ${path}`).toBeCloseTo(first.y, 1);
    }
    if (!record) test.info().annotations.push({ type: 'skip', description: 'no performance in the fixture space' });
  });

  test('Team and Conversations are told apart; Office is no rail section', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await readOnly(page);
    await page.goto(`/app/conversations?etiqueta=team&${SCOPE.slice(1)}`);
    await waitForLoaded(page);
    await expect(sections(page).getByRole('link', { name: 'Team', exact: true })).toHaveAttribute('aria-current', 'page');
    const conv = sections(page).getByRole('link', { name: 'Conversations', exact: true });
    if (await conv.count()) await expect(conv).not.toHaveAttribute('aria-current', /.*/);
    await expect(sections(page).getByRole('link', { name: 'Office', exact: true })).toHaveCount(0);
  });

  test('you live at the rail’s foot on a desk, at the end of the top bar on a phone', async ({ page }) => {
    await readOnly(page);
    const account = () => page.getByRole('button', { name: /^Open account menu/ });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/app/today${SCOPE}`);
    await waitForLoaded(page);
    // One account on screen, at the rail's foot; none in the bar.
    await expect(account()).toHaveCount(1);
    await expect(page.locator('#shell-rail').getByRole('button', { name: /^Open account menu/ })).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: /^Open account menu/ })).toHaveCount(0);
    // The clean bar: the field, the «+», calm.
    await expect(page.locator('header .field')).toBeVisible();
    await expect(page.locator('header').getByRole('button', { name: 'Add', exact: true })).toBeVisible();
    await expect(page.locator('header .calmmark')).toBeVisible();
    // What you see heads the rail.
    await expect(page.locator('#shell-rail .pick')).toBeVisible();
    const meBox = (await account().boundingBox())!;
    await account().click();
    const deskSettings = page.getByRole('menuitem', { name: 'All settings' });
    await expect(deskSettings).toBeVisible();
    const settingsBox = (await deskSettings.boundingBox())!;
    expect(settingsBox.y + settingsBox.height, 'the menu opens up from the foot').toBeLessThanOrEqual(meBox.y);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await waitForLoaded(page);
    await expect(page.locator('#shell-rail')).toHaveCount(0);
    const bar = page.locator('header');
    const chip = bar.getByRole('button', { name: /^What you see: / });
    const find = bar.getByRole('button', { name: 'Search', exact: true });
    const add = bar.getByRole('button', { name: 'Add', exact: true });
    const me = bar.getByRole('button', { name: /^Open account menu/ });
    await expect(me).toHaveCount(1);
    const [chipBox, findBox, addBox, meBox2] = await Promise.all([chip.boundingBox(), find.boundingBox(), add.boundingBox(), me.boundingBox()]);
    // One row: what you see first, then search, the «+» and you.
    expect(chipBox!.x).toBeLessThan(findBox!.x);
    expect(findBox!.x).toBeLessThan(addBox!.x);
    expect(addBox!.x).toBeLessThan(meBox2!.x);
    for (const b of [findBox, addBox, meBox2]) expect(Math.abs(b!.y + b!.height / 2 - (chipBox!.y + chipBox!.height / 2))).toBeLessThan(2);
    // The chip's menu is what you see, and nothing of yours.
    await chip.click();
    await expect(page.getByRole('menuitemradio', { name: 'All', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'All settings' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    // You open from your monogram, downward.
    await me.click();
    const settings = page.getByRole('menuitem', { name: 'All settings' });
    await expect(settings).toBeVisible();
    expect((await settings.boundingBox())!.y, 'the menu opens down').toBeGreaterThan(meBox2!.y);
    await page.keyboard.press('Escape');
    // The time is still the way home, from the rail only: no big clock on a phone.
    await expect(page.locator('header time')).toHaveCount(0);
  });

  test('on a phone, search opens from the top bar and the «+» opens Add', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await readOnly(page);
    await page.goto(`/app/today${SCOPE}`);
    await waitForLoaded(page);
    await page.locator('header').getByRole('button', { name: 'Search', exact: true }).click();
    const palette = page.getByRole('dialog', { name: 'Search' });
    await expect(palette).toBeVisible();
    await expect(palette.getByRole('combobox')).toBeFocused();
    await palette.getByRole('button', { name: 'Close Search' }).click();
    await expect(palette).toBeHidden();

    // «Añadir» brings no keyboard until the field is touched.
    await page.locator('header').getByRole('button', { name: 'Add', exact: true }).click();
    const add = page.getByRole('dialog', { name: 'Add' });
    await expect(add).toBeVisible();
    await expect(add.getByRole('combobox')).not.toBeFocused();
    await expect(add.getByRole('button', { name: 'Close Add' })).toBeVisible();
  });

  test('off a section, none is marked, and the way back is one click', async ({ page }) => {
    // ADR-167 § 4: off a section the list marks none and describes none.
    await readOnly(page);
    await page.goto(`/app/planner${SCOPE}`);
    await waitForLoaded(page);
    const planner = sections(page).getByRole('link', { name: 'Planner', exact: true });
    await expect(planner).toHaveAttribute('aria-current', 'page');

    await page.goto('/app/playwright/settings');
    await expect(sections(page).locator('[aria-current]')).toHaveCount(0);
    await expect(sections(page).locator('[aria-describedby]')).toHaveCount(0);

    await planner.click();
    await expect(page).toHaveURL(/\/app\/planner/);
    await expect(planner).toHaveAttribute('aria-current', 'page');
  });

  test('on a phone, one bar at the foot that hides nothing; Office marked on its rooms', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await readOnly(page);
    await page.goto(`/app/conversations${SCOPE}`);
    await waitForLoaded(page);

    const bar = sections(page);
    await expect(bar).toBeVisible();
    const box = (await bar.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(box.y + box.height, 'the bar sits on the foot of the screen').toBeCloseTo(vh, 0);
    expect(box.width).toBeCloseTo(390, 0);
    // A producer's four tabs; Office marked while in Conversations.
    const words = await bar.locator('.snav__word').allTextContents();
    expect(words).toEqual(['Today', 'Planner', 'Projects', 'Office']);
    await expect(bar.getByRole('link', { name: 'Office' })).toHaveAttribute('aria-current', 'true');
    // Each tab takes a finger: 48 at least.
    for (const a of await bar.getByRole('link').all()) {
      const b = (await a.boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(47.5);
      expect(b.width).toBeGreaterThanOrEqual(47.5);
    }

    // At the end of the page, the last thing on it is above the bar.
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(250);
    }
    const lastBottom = await page.evaluate(() => {
      const content = document.querySelector('#main .shell__content')!;
      const drawn = [...content.querySelectorAll('*')].filter(
        (e) => !e.closest('dialog') && (e as HTMLElement).offsetHeight > 0 && getComputedStyle(e).position !== 'fixed',
      );
      return Math.max(...drawn.map((e) => e.getBoundingClientRect().bottom));
    });
    expect(lastBottom, 'the last line of the page clears the bar').toBeLessThanOrEqual(box.y);

    // Office: its cards, a thumb's size.
    await bar.getByRole('link', { name: 'Office' }).click();
    await expect(page).toHaveURL(/\/app\/office/);
    await waitForLoaded(page);
    await expect(bar.getByRole('link', { name: 'Office' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('office-notes')).toBeVisible();
    expect((await page.getByTestId('office-notes').boundingBox())!.height).toBeGreaterThanOrEqual(71.5);
  });
});
