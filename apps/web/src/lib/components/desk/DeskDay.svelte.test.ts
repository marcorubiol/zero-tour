import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { dayAgenda } from '$lib/day-agenda';
import {
  DEV_EVENING, DEV_TODAY, DEV_TZ, DEV_WS, hotelTonight, makeSlipCtx, packedTourGig, tripWithoutHour,
} from '$lib/dev/cards-fixtures';
import DeskDay from './DeskDay.svelte';

vi.mock('$app/state', () => ({ page: { url: new URL('https://example.test/app/today') } }));
vi.mock('$lib/stores/calm.svelte', () => ({ useCalm: () => ({ on: false }) }));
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
    vi.unstubAllGlobals();
  });

  function draw(tripOnly = false) {
    const input = {
      performances: tripOnly ? [] : [packedTourGig()],
      dates: tripOnly ? [tripWithoutHour()] : [],
      viewerTz: DEV_TZ,
    };
    render(DeskDay, {
      agenda: dayAgenda(input, DEV_TODAY, DEV_EVENING),
      now: DEV_EVENING, today: DEV_TODAY, viewerTz: DEV_TZ,
      locale: 'es', workspaces: [DEV_WS], slipCtx: makeSlipCtx('es'),
      settled: true, errored: false, onretry: vi.fn(),
      stays: tripOnly ? [] : [hotelTonight()], boardNew: 3,
    });
    return within(screen.getByRole('navigation', { name: 'En carretera' }));
  }

  it('shows the next call and opens earlier stops in place', async () => {
    const road = draw();
    expect(road.getByRole('link', { name: 'Hotel' })).toBeTruthy();
    expect(road.getByRole('button', { name: 'Comidas' }).hasAttribute('disabled')).toBe(false);
    expect(road.getByRole('button', { name: /Hilo/ }).textContent).toContain('3');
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
    expect(road.getByRole('button', { name: 'Hilo' }).hasAttribute('disabled')).toBe(true);
    expect(screen.queryByTestId('desk-road-call')).toBeNull();
  });
});
