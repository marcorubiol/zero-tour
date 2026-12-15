import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { dualTime } from '$lib/datetime';
import { upcoming } from '$lib/pulse';
import { comingTiles } from '$lib/hoy';
import { DEV_NOW, DEV_TODAY, DEV_TZ, makeSlipCtx, upcomingPerfs } from '$lib/dev/cards-fixtures';
import DeskComing from './DeskComing.svelte';

describe('DeskComing', () => {
  afterEach(cleanup);

  it.each([true, false])('keeps only dates in the strip and one Planner link in the heading (wide=%s)', (wide) => {
    const tiles = comingTiles(upcoming({ performances: upcomingPerfs(), dates: [], viewerTz: DEV_TZ }, DEV_NOW, 20), DEV_TODAY, 2);
    render(DeskComing, {
      wide, tiles, settled: true, errored: false, onretry: vi.fn(),
      today: DEV_TODAY, viewerTz: DEV_TZ, slipCtx: makeSlipCtx('en'), locale: 'en',
    });
    const planner = screen.getByTestId('desk-tile-planner');
    expect(planner.getAttribute('href')).toBe('/app/planner');
    expect(planner.contains(screen.getByTestId('desk-coming-head-planner'))).toBe(true);
    expect(screen.getByTestId('desk-coming').children).toHaveLength(tiles.length);
    expect(screen.getAllByTestId('desk-tile')).toHaveLength(tiles.length);
    expect(screen.getByTestId('desk-coming').contains(planner)).toBe(false);
  });

  it('keeps the band visible with an alert and retry button when feeds fail', async () => {
    const onretry = vi.fn();
    render(DeskComing, {
      tiles: [],
      settled: true,
      errored: true,
      onretry,
      today: '2026-12-02',
      viewerTz: 'Europe/Madrid',
      slipCtx: {
        workspaceSlug: 'demo',
        workspaceSlugById: new Map(),
        workspaceTzById: new Map(),
        viewerTz: 'Europe/Madrid',
        dualTime,
        kindLabel: (k) => k,
      },
      locale: 'en',
    });

    expect(screen.getByRole('alert')).toBeTruthy();
    const retry = screen.getByRole('button', { name: /try again/i });
    await fireEvent.click(retry);
    expect(onretry).toHaveBeenCalledTimes(1);
  });
});
