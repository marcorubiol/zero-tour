import { describe, expect, test } from 'vitest';
import { buildProductionRows, countProductionOpen, type ProductionBoardContext, type ProductionPerfInput } from './production-board';
import { addManualThing, readPreparation, setThingDays } from './preparation';

const TODAY = '2026-12-16';

function makePerf(overrides: Partial<ProductionPerfInput> = {}): ProductionPerfInput {
  return {
    id: 'p1',
    slug: 'girona',
    status: 'confirmed',
    performed_at: '2026-12-18',
    start_at: null,
    hold_notice_days: null,
    person_ids: ['u1'],
    commitments: [],
    has_bolo: true,
    roadsheet_links: 1,
    prep: {},
    project: { id: 'proj-1', slug: 'vol-ras', name: 'Vol Ras', accent: '2', icon: 'peaks', initials: 'VR' },
    ...overrides,
  };
}

function makeCtx(overrides: Partial<ProductionBoardContext> = {}): ProductionBoardContext {
  return {
    todayIso: TODAY,
    horizonDays: 14,
    preparationOf: () => undefined,
    missingWord: (k) => k,
    noHourWord: 'sin hora',
    dayKeyOf: (p) => p.performed_at.slice(0, 10),
    dayLabelOf: (d) => d,
    whenLabelOf: (d) => d,
    hrefOf: (p) => `/app/ws/performance/${p.slug}`,
    spaceNameOf: () => 'cia',
    placeOf: () => ({ city: 'Girona', venue: 'Teatre' }),
    timeOf: (p) => (p.start_at ? '20h' : null),
    ...overrides,
  };
}

describe('production-board', () => {
  test('orders urgent rows before non-urgent rows, then by date ascending', () => {
    const soonNonUrgent = makePerf({ id: 'soon', performed_at: '2026-12-17', start_at: null, roadsheet_links: 1 });
    const laterUrgent = makePerf({ id: 'urgent', performed_at: '2026-12-22', start_at: '2026-12-22T19:00:00Z', roadsheet_links: 0 });
    const laterNonUrgent = makePerf({ id: 'later', performed_at: '2026-12-24', start_at: null, roadsheet_links: 1 });

    const rows = buildProductionRows([laterNonUrgent, soonNonUrgent, laterUrgent], makeCtx());
    expect(rows.map((r) => r.id)).toEqual(['urgent', 'soon', 'later']);
    expect(rows[0].hasUrgent).toBe(true);
    expect(rows[1].hasUrgent).toBe(false);
  });

  test('ignores cancelled, past, and fully ready performances', () => {
    const cancelled = makePerf({ id: 'c', status: 'cancelled', start_at: null });
    const past = makePerf({ id: 'past', performed_at: '2026-12-15', start_at: null });
    const ready = makePerf({ id: 'ok', performed_at: '2026-12-20', start_at: '2026-12-20T19:00:00Z', roadsheet_links: 1 });

    const rows = buildProductionRows([cancelled, past, ready], makeCtx());
    expect(rows).toEqual([]);
    expect(countProductionOpen([cancelled, past, ready], makeCtx())).toBe(0);
  });

  test('keeps 14-day roadsheet consistency in 30-day horizon so board and Ficha never disagree', () => {
    // 25 days out with time set and roster set, only roadsheet unshared -> Ficha does not flag it yet (> 14d).
    const farUnshared = makePerf({
      id: 'far-unshared',
      performed_at: '2027-01-10',
      start_at: '2027-01-10T19:00:00Z',
      roadsheet_links: 0,
    });
    // 25 days out with missing start time -> Ficha DOES flag it.
    const farNoTime = makePerf({
      id: 'far-no-time',
      performed_at: '2027-01-10',
      start_at: null,
      roadsheet_links: 0,
    });

    const rows = buildProductionRows([farUnshared, farNoTime], makeCtx({ horizonDays: 30 }));
    expect(rows.map((r) => r.id)).toEqual(['far-no-time']);
    expect(rows[0].missing.map((m) => m.text)).toEqual(['sin hora']);
  });

  test('includes open project manual preparation items', () => {
    let prep = addManualThing(readPreparation(null), 'Seguro RC');
    const manualId = prep.find((x) => x.id !== 'status' && x.id !== 'hours' && x.id !== 'team' && x.id !== 'sheet')!.id;
    prep = setThingDays(prep, manualId, 10);
    const p = makePerf({
      id: 'manual',
      performed_at: '2026-12-20',
      start_at: '2026-12-20T19:00:00Z',
      roadsheet_links: 1,
      prep: {},
    });
    const rows = buildProductionRows([p], makeCtx({ preparationOf: () => prep }));
    expect(rows).toHaveLength(1);
    expect(rows[0].missing).toEqual([{ text: 'Seguro RC', urgent: true }]);
    expect(countProductionOpen([p], makeCtx({ preparationOf: () => prep }))).toBe(1);
  });
});
