import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, type Page } from '@playwright/test';
import { AGENDA_PROJECT } from './agenda-fixture';

/**
 * THE SWEEP: every screen, photographed, so the interface is reviewed by
 * LOOKING and not by reading code.
 *
 * Why this exists (Marco, 18-12): four passes of agents over the code left
 * the basic flaws where they were, because a tab that touches its title, a
 * mark off its line or a patch in dark exist only in the pixels and pass
 * every test. This writes one image per screen and mode; whoever reviews
 * (a person or an agent) opens the images against a fixed list.
 *
 * It asserts nothing and is not part of the suite: it runs only with
 * `PW_SWEEP=1`, against the local suites base like every E2E
 * (`pnpm test:db`, then `PW_SWEEP=1 pnpm exec playwright test sweep`).
 * Images go to `SWEEP_DIR` (default `test-results/sweep`). `SWEEP_ONLY` is a
 * regular expression over the screen names, to photograph a few again.
 *
 * The local fixture has two performances, and an empty Planner hides what a
 * full one shows, so the first test plants a season on the fixture project
 * when there is none, and a thread on one conversation (an empty thread
 * hides the message heads). The base is rebuilt on every `pnpm test:db`, so
 * nothing is taken back.
 *
 * And it reads as a company, not as a fixture (Marco, 19-12: «quitar el ZZZ,
 * no me deja verlo bien»): before photographing, `sweep-names.sql` gives the
 * fixture's projects, venues and people the names of a small company on
 * tour. Slugs stay, so every address opens; the E2E look names up, so they
 * need the base rebuilt after a sweep.
 */

const ON = process.env.PW_SWEEP === '1';
const DIR = process.env.SWEEP_DIR ?? 'test-results/sweep';
const WS = 'playwright';
const PROJECT_SLUG = 'zzz-e2e-collab';
/** The one login of the run (auth.setup.ts), as playwright.config names it. */
const STORAGE_STATE = '.playwright/auth.json';

/** The suites base's own container (`scripts/test-db.mjs`): local by construction. */
const SUITES_DB = 'supabase_db_zerotour-suites';
const NAMES_SQL = resolve(process.cwd(), '../../supabase/fixtures/sweep-names.sql');

/** The conversation that gets a thread: `conversation` (001) stays the empty one. */
const THREAD_SLUG = 'zzz-difusion-conversation-002';

type Screen = { name: string; path: string; tab?: string };

/** The screens whose address does not depend on what was planted. */
const FIXED: Screen[] = [
  { name: 'today', path: '/app/today' },
  { name: 'planner-agenda', path: '/app/planner?view=agenda' },
  { name: 'planner-month', path: '/app/planner?view=month' },
  { name: 'planner-board', path: '/app/planner?view=board' },
  { name: 'planner-season', path: '/app/planner?view=season' },
  { name: 'projects', path: '/app/projects' },
  { name: 'conversations', path: '/app/conversations' },
  { name: 'conversations-envios', path: '/app/conversations?view=envios' },
  { name: 'books', path: '/app/books' },
  { name: 'notes', path: '/app/notes' },
  { name: 'office', path: '/app/office' },
  { name: 'workspace', path: `/app/${WS}` },
  { name: 'settings', path: `/app/${WS}/settings` },
  { name: 'project', path: `/app/${WS}/project/${PROJECT_SLUG}` },
  { name: 'project-difusion', path: `/app/${WS}/project/zzz-difusion` },
  { name: 'line', path: `/app/${WS}/project/zzz-difusion/line/zzz-difusion-2026-27` },
  { name: 'conversation', path: `/app/${WS}/conversation/zzz-difusion-conversation-001` },
  { name: 'person', path: `/app/${WS}/person/zzz-difusion-contact-010` },
  { name: 'organization', path: `/app/${WS}/organization/zzz-difusion-venue-001` },
  { name: 'venue', path: `/app/${WS}/venue/zzz-e2e-venue` },
];

const SEASON: Array<[offset: number, venue: string, city: string, country: string, status: string]> = [
  [-9, 'Teatre Municipal', 'Girona', 'ES', 'done'],
  [-4, 'Sala Beckett', 'Barcelona', 'ES', 'done'],
  [0, 'Teatro Arriaga', 'Bilbao', 'ES', 'confirmed'],
  [1, 'Teatro Principal', 'Donostia', 'ES', 'confirmed'],
  [2, 'Teatro Gayarre', 'Pamplona', 'ES', 'confirmed'],
  [5, 'Espace des Arts', 'Chalon-sur-Saône', 'FR', 'confirmed'],
  [6, 'Théâtre de la Croix-Rousse', 'Lyon', 'FR', 'confirmed'],
  [7, 'Théâtre Garonne', 'Toulouse', 'FR', 'hold_1'],
  [12, 'Teatro Rivoli', 'Porto', 'PT', 'confirmed'],
  [13, 'Teatro São Luiz', 'Lisboa', 'PT', 'confirmed'],
  [13, 'Centro Cultural de Belém', 'Lisboa', 'PT', 'hold'],
  [19, 'Teatro Principal', 'Zaragoza', 'ES', 'proposed'],
  [24, 'Teatre El Musical', 'València', 'ES', 'confirmed'],
  [25, 'Teatro Circo', 'Murcia', 'ES', 'confirmed'],
  [31, 'Les Halles de Schaerbeek', 'Bruxelles', 'BE', 'confirmed'],
  [32, 'Vooruit', 'Gent', 'BE', 'confirmed'],
  [33, 'Schauspiel Köln', 'Köln', 'DE', 'hold_2'],
  [40, 'Piccolo Teatro', 'Milano', 'IT', 'confirmed'],
  [41, 'Teatro Stabile', 'Torino', 'IT', 'confirmed'],
  [47, 'Théâtre Saint-Gervais', 'Genève', 'CH', 'proposed'],
  [55, 'Teatro Central', 'Sevilla', 'ES', 'confirmed'],
  [56, 'Teatro Cervantes', 'Málaga', 'ES', 'confirmed'],
  [63, 'Teatro Colón', 'A Coruña', 'ES', 'hold'],
  [70, 'Teatro Calderón', 'Valladolid', 'ES', 'confirmed'],
  [78, 'Auditori de Tarragona', 'Tarragona', 'ES', 'confirmed'],
  [85, 'Teatro Jovellanos', 'Gijón', 'ES', 'confirmed'],
  [92, 'Teatro Romea', 'Murcia', 'ES', 'proposed'],
  [104, 'Mercat de les Flors', 'Barcelona', 'ES', 'confirmed'],
];

function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Madrid' });
}

type Res = { status: number; json: Record<string, unknown> | null };
function api(page: Page, method: string, path: string, body?: unknown): Promise<Res> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const r = await fetch(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* a 204 */
      }
      return { status: r.status, json };
    },
    { method, path, body },
  );
}

/** Settled enough to photograph: nothing in `main` says it is loading. */
async function settle(page: Page): Promise<void> {
  const busy = page.getByRole('main').locator('[aria-busy="true"]');
  await busy
    .first()
    .waitFor({ state: 'detached', timeout: 15_000 })
    .catch(() => {});
  // A lens swaps its skeleton for the drawing after the last answer lands.
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
  await page.waitForTimeout(900);
}

/** Off every control: a resting pointer paints a hover that is not the page. */
async function park(page: Page): Promise<void> {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(150);
}

async function fichaSlug(page: Page): Promise<string | null> {
  const r = await api(
    page,
    'GET',
    `/api/performances?project_id=${AGENDA_PROJECT}&status=any&from=${day(5)}&to=${day(5)}&limit=5`,
  );
  const items = (r.json?.items as { slug: string }[] | undefined) ?? [];
  return items[0]?.slug ?? null;
}

async function screens(page: Page): Promise<Screen[]> {
  const slug = (await fichaSlug(page)) ?? 'zzz-e2e-agenda-1';
  const ficha = `/app/${WS}/performance/${slug}`;
  return [
    ...FIXED,
    { name: 'ficha-hoja', path: ficha },
    { name: 'ficha-viaje', path: ficha, tab: 'Travel' },
    { name: 'ficha-equipo', path: ficha, tab: 'Team' },
    { name: 'ficha-gestion', path: ficha, tab: 'Admin' },
    // Last, so the numbers of the screens above stay what the notes cite.
    { name: 'conversation-hilo', path: `/app/${WS}/conversation/${THREAD_SLUG}` },
  ];
}

async function open(page: Page, s: Screen): Promise<void> {
  await page.goto(s.path);
  await settle(page);
  if (s.tab) {
    await page
      .getByRole('tab', { name: s.tab })
      .first()
      .click({ timeout: 5_000 })
      .catch(() => {});
    await settle(page);
  }
}

test.describe('sweep', () => {
  test.skip(!ON, 'the sweep runs only with PW_SWEEP=1');
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(15 * 60_000);

  test('plant a season when the fixture has none', async ({ page }) => {
    // Names a person reads, first: every screen is drawn with them.
    execFileSync('docker', ['exec', '-i', SUITES_DB, 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], {
      input: readFileSync(NAMES_SQL),
      stdio: ['pipe', 'ignore', 'inherit'],
    });
    await page.goto('/app/today');
    await settle(page);
    const have = await api(
      page,
      'GET',
      `/api/performances?project_id=${AGENDA_PROJECT}&status=any&from=${day(0)}&to=${day(120)}&limit=200`,
    );
    if (((have.json?.items as unknown[] | undefined) ?? []).length >= 15) return;
    for (const [offset, venue, city, country, status] of SEASON) {
      await api(page, 'POST', '/api/performances', {
        project_id: AGENDA_PROJECT,
        performed_at: day(offset),
        venue_name: venue,
        city,
        country,
        status,
      });
    }
    const trips: Array<[number, string, string, string]> = [
      [4, 'outbound', 'Barcelona', 'Chalon-sur-Saône'],
      [8, 'return', 'Toulouse', 'Barcelona'],
      [11, 'outbound', 'Barcelona', 'Porto'],
      [14, 'return', 'Lisboa', 'Barcelona'],
    ];
    for (const [offset, direction, from, to] of trips) {
      await api(page, 'POST', '/api/dates', {
        project_id: AGENDA_PROJECT,
        kind: 'travel_day',
        starts_at: `${day(offset)}T08:00:00.000Z`,
        ends_at: null,
        all_day: true,
        title: null,
        travel_direction: direction,
        origin_city: from,
        destination_city: to,
        city: to,
        status: 'confirmed',
      });
    }
    // A thread with something said: an empty one hides the message heads
    // (their icon, who, when), which the second pass could not look at.
    const conv = await api(page, 'GET', `/api/conversations/${THREAD_SLUG}?workspace=${WS}`);
    const convId = (conv.json?.item as { id?: string } | undefined)?.id;
    if (convId) {
      const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
      await api(page, 'POST', `/api/conversations/${convId}/events`, {
        kind: 'call',
        direction: 'outbound',
        body: 'Called about the autumn dates. They ask for the dossier and two options in October.',
        occurred_at: ago(6),
      });
      await api(page, 'POST', `/api/conversations/${convId}/events`, {
        kind: 'email',
        direction: 'inbound',
        body: 'Thanks for the dossier. The 17th works for us; can you hold it until Friday?',
        occurred_at: ago(3),
      });
      await api(page, 'POST', `/api/conversations/${convId}/events`, { kind: 'note', direction: null, body: 'They pay travel for five.', occurred_at: ago(2) });
      await api(page, 'POST', '/api/messages', {
        anchor_kind: 'conversation',
        anchor_id: convId,
        facet_id: null,
        performance_id: null,
        body: 'I hold the 17th in the Planner. Who answers them?',
      });
    }
  });

  for (const mode of [
    { tag: 'desktop', viewport: { width: 1440, height: 900 }, scale: 1, scheme: 'light' as const },
    { tag: 'desktop-dark', viewport: { width: 1440, height: 900 }, scale: 1, scheme: 'dark' as const },
    { tag: 'mobile', viewport: { width: 390, height: 844 }, scale: 2, scheme: 'light' as const },
  ]) {
    test(`photograph every screen: ${mode.tag}`, async ({ browser }) => {
      mkdirSync(DIR, { recursive: true });
      const context = await browser.newContext({
        storageState: STORAGE_STATE,
        viewport: mode.viewport,
        deviceScaleFactor: mode.scale,
        colorScheme: mode.scheme,
        locale: 'en-GB',
        timezoneId: 'Europe/Madrid',
        ignoreHTTPSErrors: true,
      });
      const page = await context.newPage();
      await page.goto('/app/today');
      await settle(page);
      const only = process.env.SWEEP_ONLY ? new RegExp(process.env.SWEEP_ONLY) : null;
      const list = (await screens(page)).map((s, i) => ({ ...s, n: i + 1 })).filter((s) => !only || only.test(s.name));
      for (const s of list) {
        const base = `${DIR}/${String(s.n).padStart(2, '0')}-${s.name}--${mode.tag}`;
        await open(page, s);
        await park(page);
        await page.screenshot({ path: `${base}.png` });
        // The fold below, on the shapes where the first screen is not the page.
        if (mode.tag !== 'desktop-dark') {
          await page.mouse.move(mode.viewport.width / 2, mode.viewport.height / 2);
          await page.mouse.wheel(0, mode.viewport.height - 120);
          await page.waitForTimeout(500);
          const moved = await page.evaluate(() => {
            const scrollers = [document.scrollingElement, ...Array.from(document.querySelectorAll('*'))].filter(
              (el): el is Element => !!el && el.scrollTop > 40,
            );
            return scrollers.length > 0;
          });
          await park(page);
          if (moved) await page.screenshot({ path: `${base}--fold2.png` });
        }
      }
      await context.close();
    });
  }
});
