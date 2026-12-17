import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { upcoming } from '$lib/pulse';
import { dayAgenda } from '$lib/day-agenda';
import {
  DEV_EVENING, DEV_TODAY, DEV_TZ, DEV_WS, hotelTonight, makeSlipCtx, packedTourGig, tripWithoutHour, upcomingDates, upcomingPerfs,
} from '$lib/dev/cards-fixtures';
import DeskDay from './DeskDay.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('https://example.test/app/today') } }));
const calm = vi.hoisted(() => ({ on: false }));
vi.mock('$lib/stores/calm.svelte', () => ({ useCalm: () => calm }));
vi.mock('@tanstack/svelte-query', async (orig) => ({
  ...await orig<typeof import('@tanstack/svelte-query')>(),
  createQuery: () => ({ subscribe: (run: (v: object) => void) => { run({}); return () => {}; } }),
  useQueryClient: () => ({}),
}));

describe('Hoy en el teléfono (ADR-349)', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (media: string) => ({
      media, matches: media.includes('47.999rem'), addEventListener() {}, removeEventListener() {},
    }));
    vi.stubGlobal('CSS', { supports: () => true });
  });
  afterEach(() => {
    cleanup();
    calm.on = false;
    vi.unstubAllGlobals();
  });

  const props = {
    now: DEV_EVENING, today: DEV_TODAY, viewerTz: DEV_TZ,
    locale: 'es' as const, workspaces: [DEV_WS], slipCtx: makeSlipCtx('es'),
    settled: true, errored: false, onretry: vi.fn(),
  };
  function draw(tripOnly = false) {
    const input = {
      performances: tripOnly ? [] : [packedTourGig()],
      dates: tripOnly ? [tripWithoutHour()] : [],
      viewerTz: DEV_TZ,
    };
    render(DeskDay, {
      agenda: dayAgenda(input, DEV_TODAY, DEV_EVENING),
      ...props,
      stays: tripOnly ? [] : [hotelTonight()], boardNew: 3,
    });
    return within(screen.getByRole('navigation', { name: 'En carretera' }));
  }

  function expectPeek(slug: string) {
    for (const link of screen.getAllByRole('link', { name: 'Hoja de ruta' })) {
      const url = new URL((link as HTMLAnchorElement).href);
      expect(url.pathname).toBe('/app/today');
      expect(url.searchParams.get('peek')).toBe('performance/muk-cia/' + slug);
    }
  }

  it('keeps the normal poster on Hoy when opening the road sheet', () => {
    draw();
    expectPeek('garonne-30-nov');
  });

  it('in calm shows only the next stop, its sheet, travel and a real clash', () => {
    calm.on = true;
    const input = { performances: [packedTourGig()], dates: [tripWithoutHour()], viewerTz: DEV_TZ };
    render(DeskDay, { ...props, agenda: dayAgenda(input, DEV_TODAY, DEV_EVENING), hasClash: () => true });
    expect(screen.getByRole('heading', { name: 'Pasada técnica' })).toBeTruthy();
    expect(screen.getByText('18h45')).toBeTruthy();
    expect(screen.queryByTestId('desk-agenda')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'En carretera' })).toBeNull();
    expectPeek('garonne-30-nov');
    expect(screen.getByRole('link', { name: 'Viaje' }).getAttribute('href')).toContain('dev-trip-el-masnou');
    expect(screen.getByRole('link', { name: 'Choque en esta fecha' }).getAttribute('href')).toMatch(/#clash$/);
  });

  it('in calm gives the next performance its date, city and own peek', () => {
    calm.on = true;
    const [next] = upcoming({ performances: upcomingPerfs(), dates: [], viewerTz: DEV_TZ }, DEV_EVENING, 1);
    render(DeskDay, { ...props, agenda: null, next });
    expect(screen.getByRole('heading', { name: 'Zaragoza' })).toBeTruthy();
    expect(screen.getByText('Teatro Principal')).toBeTruthy();
    expect(screen.getByText(/2 dic/i).getAttribute('datetime')).toBe('2026-12-02');
    expectPeek('zaragoza-2-dic');
    expect(screen.queryByRole('link', { name: 'Cómo llegar' })).toBeNull();
  });

  it('in calm gives tomorrow’s rehearsal its time, place and day sheet', () => {
    calm.on = true;
    const dates = [{ ...upcomingDates()[1], starts_at: '2026-12-01T09:00:00Z' }];
    const [next] = upcoming({ performances: upcomingPerfs(), dates, viewerTz: DEV_TZ }, DEV_EVENING, 1);
    render(DeskDay, { ...props, agenda: null, next });
    expect(screen.getByRole('heading', { name: 'Ensayo' })).toBeTruthy();
    expect(screen.getByText('10h').parentElement?.textContent).toContain('Girona · Nave 4');
    expect(screen.getByRole('link', { name: /Abrir el día/ }).getAttribute('href')).toContain('2026-12-01');
  });

  it('in calm leaves a free day without invented hours or a sheet', () => {
    calm.on = true;
    render(DeskDay, { ...props, agenda: null });
    expect(screen.getByText(/Día libre/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Hoja de ruta' })).toBeNull();
  });

  it('shows the next call and opens earlier stops in place', async () => {
    const road = draw();
    expect(road.getByRole('link', { name: 'Hotel' })).toBeTruthy();
    expect(road.getByRole('button', { name: 'Comidas' }).hasAttribute('disabled')).toBe(false);
    expect(road.getByRole('button', { name: /Chat del equipo/ }).textContent).toContain('3');
    expect(screen.getByTestId('desk-road-call').textContent).toMatch(/En 45 min.*Pasada técnica.*18h45/);
    const earlier = screen.getByRole('button', { name: /Ver 3 anteriores/ });
    const list = screen.getByTestId('desk-agenda');
    expect(list.textContent).not.toContain('Montaje de luces');
    await fireEvent.click(earlier);
    expect(earlier.getAttribute('aria-expanded')).toBe('true');
    expect(list.textContent).toContain('Montaje de luces');
    await fireEvent.click(earlier);
    expect(list.textContent).not.toContain('Montaje de luces');
  });

  it('links to an untimed trip without claiming a ticket, hotel or team chat', () => {
    const road = draw(true);
    expect(road.getByRole('link', { name: 'Viaje' }).getAttribute('href')).toContain('dev-trip-el-masnou');
    expect(road.getByRole('button', { name: 'Hotel' }).hasAttribute('disabled')).toBe(true);
    expect(road.getByRole('button', { name: 'Chat del equipo' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByTestId('desk-road-call')).toBeNull();
  });
});
