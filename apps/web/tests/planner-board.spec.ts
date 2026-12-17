import { test, expect, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { AGENDA_PROJECT, clearAgenda, plantAgenda, type PlantedAgenda } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * HORIZONTAL PRODUCTION & AVAILABILITY BOARD:
 * - Rows = people (or shows) fixed in a sticky left rail — every person/show visible without +N paging.
 * - Columns = days scrolling horizontally inside `.board__scroll` (zero document sideways overflow at 390 px).
 * - Availability (unavailability blocks) shown automatically on Board alongside bookings and clashes.
 * - Clicking a clash or day header opens DayOpen in place beneath the board.
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

async function board(page: Page, extra = '&scope=s:playwright') {
  await page.goto(`/app/planner?view=board${extra}`);
  await waitForLoaded(page);
  await expect(page.getByTestId('board-heads')).toBeVisible();
}
async function phonePage(browser: Browser) {
  const ctx = await browser.newContext(PHONE);
  return { ctx, page: await ctx.newPage() };
}

test.describe('the board (availability & roster matrix)', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  let made: PlantedAgenda | null = null;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    made = await plantAgenda(page);
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    await clearAgenda(page, made);
    await page.close();
  });

  test('ON A PHONE THE BOARD IS THE THIRD VIEW, WITH ZERO SIDEWAYS PAGE OVERFLOW', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    await board(page);
    await expect(page).toHaveURL(/view=board/);
    await expect(page.locator('.cal__view:visible')).toHaveCount(4);
    await expect(page.getByTestId('planner-season-toggle')).toBeVisible();
    await expect(page.locator('.cal__view--on')).toHaveText(/^(Board|Tablero)$/);
    await expect(page.locator('.cal__dial')).toBeVisible();
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(sideways, 'the board overflows the viewport at 390').toBeLessThanOrEqual(0);
    await page.reload();
    await waitForLoaded(page);
    await expect(page).toHaveURL(/view=board/);
    await ctx.close();
  });

  test('On a desk each person/show has one horizontal row aligned with the date columns', async ({ page }) => {
    await board(page);
    const heads = await page.getByTestId('board-head').count();
    expect(heads).toBeGreaterThan(0);
    const dayHeads = await page.locator('.board__dayhead').count();
    expect(dayHeads).toBeGreaterThan(0);
    const cells = await page.getByTestId('board-cell').count();
    expect(cells).toBe(heads * dayHeads);
    await expect(page.locator('.cal__arw'), 'the Board can step through months').toHaveCount(2);
  });

  test('a double booking gives each destination its own link and opens the conflict in place', async ({ page }) => {
    const person = '00000000-0000-4000-8000-000000000012';
    const day = made!.today;
    await page.route('**/api/team?*', route => route.fulfill({ json: { items: [
      { person_id: person, full_name: 'Alex Vidal', project_ids: [AGENDA_PROJECT], slug: 'alex' },
    ] } }));
    await page.route('**/api/performances?*', async route => {
      const response = await route.fetch();
      const data = await response.json();
      const original = data.items?.find((p: { id: string }) => p.id === made!.performances[0]);
      if (original) {
        original.person_ids = [person];
        data.items.push({
          ...original, id: '00000000-0000-4000-8000-000000000013', slug: 'second-stop',
          project: { ...original.project, id: '00000000-0000-4000-8000-000000000014', name: 'Bosc' },
          venue_name: 'Teatre Blau', city: 'Balma',
        });
      }
      await route.fulfill({ response, json: data });
    });
    await board(page, '&scope=s:playwright&lanes=person');
    const cell = page.locator(`[data-testid="board-cell"][data-day="${day}"]`).filter({ hasText: 'Balma' });
    await expect(cell.getByTestId('route-clash')).toContainText('Alex Vidal');
    await expect(cell.getByRole('link')).toHaveCount(2);
    await expect(cell.getByRole('link', { name: /Girona/ })).toBeVisible();
    await expect(cell.getByRole('link', { name: /Balma/ })).toHaveAttribute('href', /second-stop/);
    await cell.getByTestId('route-clash').click();
    await expect(page.getByTestId('day-open')).toHaveAttribute('data-day', day);
    await page.getByTestId('day-open-close').click();
    await expect(page.getByTestId('day-open')).toHaveCount(0);
  });

  test('availability blocks appear automatically on Board by person without toggling Who is out', async ({ page }) => {
    const person = '00000000-0000-4000-8000-000000000015';
    const day = made!.today;
    const wsRes = await page.request.get('/api/workspaces');
    const wsJson = (await wsRes.json()) as { items?: { id: string; slug: string }[]; workspaces?: { id: string; slug: string }[] };
    const ws = (wsJson.workspaces ?? wsJson.items ?? []).find((w) => w.slug === 'playwright') ?? (wsJson.workspaces ?? wsJson.items ?? [])[0];
    await page.route('**/api/team?*', route => route.fulfill({ json: { items: [
      { person_id: person, full_name: 'Pau Serra', project_ids: [AGENDA_PROJECT], slug: 'pau' },
    ] } }));
    await page.route('**/api/availability?*', route => route.fulfill({ json: { items: [
      {
        id: 'blk-e2e-pau',
        workspace_id: ws?.id,
        person_id: person,
        starts_on: day,
        ends_on: day,
        certainty: 'unavailable',
        note: null,
        person: { id: person, slug: 'pau', full_name: 'Pau Serra' },
      },
    ] } }));
    await board(page, '&scope=s:playwright&lanes=person');
    await expect(page.getByTestId('board-head').filter({ hasText: 'Pau Serra' })).toBeVisible();
    await expect(page.locator(`[data-testid="board-cell"][data-day="${day}"] [data-testid="route-away"]`)).toBeVisible();
  });

  test('active-days filter toggles cleanly and quiet gap columns expand in place', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await board(page, '&scope=s:playwright&lanes=person');
    await expect(page.locator('.bcard').first()).toBeVisible();
    const width = (await page.locator('.board__scroll').boundingBox())!.width;
    expect(width).toBeGreaterThan(900);
    const activeBtn = page.locator('.board__seg-btn').nth(1);
    await activeBtn.click();
    await expect(activeBtn).toHaveAttribute('aria-pressed', 'true');
    const dayHead = page.locator('.board__dayhead').first();
    await dayHead.click();
    await expect(page.getByTestId('day-open')).toBeVisible();
  });

  test('ONE SHOW ON SCREEN OPENS BY PERSON, AND THE ADDRESS SAYS SO; A PERSON IS ONE ROW', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('zerotour:calendar:group', 'scope'));
    await board(page, `&scope=p:${AGENDA_PROJECT}`);
    await expect(page).toHaveURL(/lanes=person/);
    await expect(page.locator('.cal__dial-v--on')).toHaveText(/^(Person|Persona)$/);
    const names = await page.getByTestId('board-head').evaluateAll((hs) => hs.map((h) => h.getAttribute('title')));
    expect(new Set(names).size, 'someone has two rows').toBe(names.length);
  });

  test('THE DIAL WRITES ITS AXIS, AND A RELOAD KEEPS IT', async ({ page }) => {
    await board(page, '&scope=s:playwright&lanes=scope');
    await page.locator('.cal__dial-v', { hasText: /^(Person|Persona)$/ }).click();
    await expect(page).toHaveURL(/lanes=person/);
    await page.reload();
    await waitForLoaded(page);
    await expect(page.locator('.cal__dial-v--on')).toHaveText(/^(Person|Persona)$/);
    await page.locator('.cal__dial-v', { hasText: /^(Show|Espectáculo)$/ }).click();
    await expect(page).toHaveURL(/lanes=scope/);
  });

  test('Agenda -> Board opens stably without vanish/reappear flicker, and Board + bottom Planner tab refresh back to Today', async ({ browser }) => {
    const { ctx, page } = await phonePage(browser);
    try {
      await page.goto('/app/planner?view=agenda&scope=s:playwright');
      await waitForLoaded(page);

      // Watch the DOM for any BoardTable unmount/remount or fallback AgendaRoute flash while switching Agenda -> Board.
      await page.evaluate(() => {
        const w = window as unknown as { __boardStats: { mounted: number; unmounted: number; legacyFlashes: number } };
        w.__boardStats = { mounted: 0, unmounted: 0, legacyFlashes: 0 };
        let hadGrid = false;
        const obs = new MutationObserver(() => {
          const grid = document.querySelector('.board__grid');
          const hasGrid = Boolean(grid);
          if (hasGrid && !hadGrid) w.__boardStats.mounted += 1;
          if (!hasGrid && hadGrid) w.__boardStats.unmounted += 1;
          hadGrid = hasGrid;
          if (document.querySelector('.rt')) w.__boardStats.legacyFlashes += 1;
        });
        obs.observe(document.body, { childList: true, subtree: true });
      });

      const boardBtn = page.locator('.cal__view', { hasText: /^(Board|Tablero)$/ });
      await boardBtn.tap();
      await expect(page.getByTestId('board-heads')).toBeVisible();
      // Let any background fetches settle and confirm the grid never disappeared and reappeared.
      await page.waitForTimeout(1500);
      const stats = await page.evaluate(() => (window as unknown as { __boardStats: { mounted: number; unmounted: number; legacyFlashes: number } }).__boardStats);
      expect(stats.unmounted, 'Board grid unmounted after appearing (flicker)').toBe(0);
      expect(stats.legacyFlashes, 'Legacy AgendaRoute flashed before BoardTable').toBe(0);
      expect(stats.mounted, 'Board grid should mount once').toBe(1);

      const boardScrollLeft = () =>
        page.evaluate(() => document.querySelector<HTMLElement>('.board__scroll')?.scrollLeft ?? -1);

      await expect.poll(boardScrollLeft, { timeout: 3000 }).toBeLessThanOrEqual(4);
      // Hard stop at Today: no past day columns before Today on open, scrollLeft === 0, and Today sits right after ‹ Earlier.
      const firstBoardDay = await page.locator('.board__dayhead').first().getAttribute('data-day');
      expect(firstBoardDay).toBe(made!.today);
      expect(await boardScrollLeft()).toBe(0);

      // Tapping the discrete left-edge «Earlier» door reveals earlier days in this month.
      const pastDoor = page.locator('.board__pasthead');
      await expect(pastDoor).toBeVisible();
      await pastDoor.tap();
      await expect
        .poll(async () => ((await page.locator('.board__dayhead').first().getAttribute('data-day')) ?? '9999') < made!.today)
        .toBe(true);

      // Scroll horizontally away from Today, then tap the active Board button: refreshes, restores hard stop at Today, and returns to Today.
      await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>('.board__scroll');
        if (scroller) scroller.scrollLeft = scroller.scrollWidth;
      });
      expect(await boardScrollLeft()).toBeGreaterThan(20);

      const refetchFromBoard = page.waitForRequest((r) => r.url().includes('/api/'));
      await boardBtn.tap();
      await refetchFromBoard;
      await expect.poll(() => page.locator('.board__dayhead').first().getAttribute('data-day'), { timeout: 3000 }).toBe(made!.today);
      await expect.poll(boardScrollLeft, { timeout: 3000 }).toBeLessThanOrEqual(4);

      // Wait for arrival guard + refresh mark to clear, scroll away again, then tap the bottom Planner tab.
      await page.waitForTimeout(1300);
      await page.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        const scroller = document.querySelector<HTMLElement>('.board__scroll');
        if (scroller) scroller.scrollLeft = scroller.scrollWidth;
      });
      expect(await boardScrollLeft()).toBeGreaterThan(20);

      const refetchFromNav = page.waitForRequest((r) => r.url().includes('/api/'));
      await page.locator('[data-testid="lens-nav"] a[href="/app/planner"]').tap();
      await refetchFromNav;
      await expect.poll(boardScrollLeft, { timeout: 3000 }).toBeLessThanOrEqual(4);
    } finally {
      await ctx.close();
    }
  });
});
