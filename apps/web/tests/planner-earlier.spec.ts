import { test, expect, type Browser, type Page } from '@playwright/test';
import { waitForLoaded } from './loaded';
import { AGENDA_PROJECT, clearAgenda, plantAgenda, type PlantedAgenda } from './agenda-fixture';

const EMAIL = process.env.PW_TEST_EMAIL;
const PASSWORD = process.env.PW_TEST_PASSWORD;

/**
 * HARD STOP AT TODAY + EXPLICIT BORDER DOOR (Option B across Agenda, Ruta, Board, and Month):
 * - Opening asks for nothing in the past, and scrolling/wheeling up at the top never accidentally pulls the past.
 * - Board starts right at Today (no past columns to the left) with a slim left-edge «Earlier» door.
 * - Agenda starts at Today with a discrete «Earlier» button above Today.
 * - Month starts at this week with a two-step door: first «Earlier this month» (hidden weeks of this month),
 *   then the previous month by name, without jumping the current week on screen.
 * - Once nothing lies further back, the door becomes a quiet fact (`data-past="none"`).
 */

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const VIEWS = [
  { name: 'agenda', query: 'view=agenda', fold: 'off', door: '[data-testid="agenda-earlier"]' },
  { name: 'route', query: 'view=agenda', fold: 'on', door: '[data-testid="agenda-earlier"]' },
  { name: 'board', query: 'view=board', fold: 'off', door: '.board__pasthead' },
  { name: 'month', query: 'view=month', fold: 'off', door: '[data-testid="month-earlier"]' },
] as const;
type View = (typeof VIEWS)[number];

async function openView(page: Page, v: View) {
  await page.addInitScript((fold) => localStorage.setItem('zerotour:planner:agenda-folded', fold), v.fold);
  await page.goto(`/app/planner?${v.query}&scope=s:playwright`);
  await waitForLoaded(page);
}

async function run(page: Page, v: View, phone: boolean) {
  await openView(page, v);
  const past = page.getByTestId(v.name === 'month' ? 'month-past' : 'agenda-past');
  const asked: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/(performances|dates)\?/.test(r.url())) asked.push(r.url());
  });

  // Opening asks for nothing in the past and shows the explicit door.
  await page.waitForTimeout(800);
  await expect(past).toHaveAttribute('data-past', 'more');

  const firstDay = () =>
    page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-day]')].map((e) => e.dataset.day ?? '').sort()[0] ?? '');
  const opened = await firstDay();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
  if (v.name === 'route') {
    const first = today.slice(0, 7) + '-01';
    const offset = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7;
    expect(opened, 'the folded route opens on the Monday containing the first').toBe(addDays(first, -offset));
  } else if (v.name === 'board') {
    expect(opened, 'the board starts right at Today (hard stop)').toBe(today);
  } else {
    expect(opened >= addDays(today, -7), 'the view opened already loaded backwards').toBe(true);
  }

  // Scrolling up at the top never drifts into the past automatically.
  const askedBeforeScroll = asked.length;
  await page.mouse.move(200, 300);
  await page.mouse.wheel(0, -500);
  await page.waitForTimeout(500);
  expect(await firstDay(), 'scrolling up loaded the past without clicking the door').toBe(opened);
  const backwardsAuto = asked.slice(askedBeforeScroll).filter((u) => /limit=1/.test(u) && (new URL(u).searchParams.get('to') ?? '9999') < opened);
  expect(backwardsAuto, 'scrolling up probed the past automatically').toHaveLength(0);

  // Clicking the explicit border door steps backwards cleanly until the honest end.
  let steps = 0;
  for (let i = 0; i < 6 && (await past.getAttribute('data-past')) !== 'none'; i++) {
    const before = await firstDay();
    const door = page.locator(v.door);
    await expect(door).toBeVisible();
    if (phone) await door.tap();
    else await door.click();
    await expect(past).not.toHaveAttribute('data-past', 'loading', { timeout: 15_000 });
    const after = await firstDay();
    if (after < before) steps++;
    // Bring the door back into view for the next step.
    if (v.name === 'board') {
      await page.evaluate(() => {
        const s = document.querySelector<HTMLElement>('.board__scroll');
        if (s) s.scrollTo({ left: 0, behavior: 'instant' });
      });
    } else {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    }
  }
  expect(steps, 'clicking the earlier door loaded nothing').toBeGreaterThan(0);
  expect((await firstDay()) < opened, 'nothing before the opening came').toBe(true);
  await expect(past).toHaveAttribute('data-past', 'none');
  await expect(past).not.toHaveText('');
  await expect(page.locator(v.door)).toHaveCount(0);
}

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function phonePage(browser: Browser) {
  const ctx = await browser.newContext(PHONE);
  return { ctx, page: await ctx.newPage() };
}

test.describe('hard stop at Today + explicit border door for the past', () => {
  test.skip(!EMAIL || !PASSWORD, 'Set PW_TEST_EMAIL / PW_TEST_PASSWORD.');

  let made: PlantedAgenda | null = null;
  const pastIds: string[] = [];

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    made = await plantAgenda(page);
    for (const back of [40, 70]) {
      const day = new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
      const res = await page.request.post('/api/dates', {
        data: {
          project_id: AGENDA_PROJECT,
          kind: 'rehearsal',
          starts_at: `${day}T09:00:00.000Z`,
          ends_at: null,
          all_day: false,
          title: 'ZZZ E2E Earlier',
          venue_name: null,
          city: null,
          status: 'tentative',
          line_id: null,
          performance_id: null,
        },
      });
      expect(res.status(), 'the past could not be planted').toBe(201);
      pastIds.push(((await res.json()) as { date: { id: string } }).date.id);
    }
    await page.close();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    const page = await browser.newPage();
    await page.goto('/app/today');
    for (const id of pastIds.splice(0)) await page.request.delete(`/api/dates/${id}`);
    await clearAgenda(page, made);
    await page.close();
  });

  test('Month reveals earlier weeks of the current month first, then the previous month on the second click', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openView(page, VIEWS[3]);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
    const dayOfMonth = Number(today.slice(8, 10));
    const door = page.getByTestId('month-earlier');
    await expect(door).toBeVisible();
    if (dayOfMonth > 7) {
      // Mid-month: step 1 reveals earlier weeks of THIS month without jumping to the previous month yet.
      await expect(door).toHaveText(/Earlier this month|Semanas anteriores|Setmanes anteriors|Semaines précédentes/);
      await door.click();
      await expect(page.getByTestId('month-past')).not.toHaveAttribute('data-past', 'loading', { timeout: 15_000 });
      await expect.poll(() => page.locator('.cal__grid [data-month-start]').first().getAttribute('data-month-start')).toBe(today.slice(0, 7));
      // Now the door names the previous month for step 2.
      await expect(door).not.toHaveText(/Earlier this month|Semanas anteriores|Setmanes anteriors|Semaines précédentes/);
    }
    await door.click();
    await expect(page.getByTestId('month-past')).not.toHaveAttribute('data-past', 'loading', { timeout: 15_000 });
    const firstMonthAfter = await page.locator('.cal__grid [data-month-start]').first().getAttribute('data-month-start');
    expect(firstMonthAfter! < today.slice(0, 7)).toBe(true);
  });

  for (const v of VIEWS) {
    test(`${v.name} on a desk: hard stop at Today, explicit door loads the past until the honest end`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      await run(page, v, false);
    });

    test(`${v.name} on a phone: hard stop at Today, explicit door loads the past until the honest end`, async ({ browser }) => {
      test.setTimeout(90_000);
      const { ctx, page } = await phonePage(browser);
      try {
        await run(page, v, true);
      } finally {
        await ctx.close();
      }
    });
  }
});
