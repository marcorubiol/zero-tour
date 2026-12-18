import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { DateEvent, PerformanceEvent } from '$lib/month-events';
import { clashKey, perfClashes, readAcknowledged, writeAcknowledged } from './perf-clash';

const TZ = 'Europe/Madrid';
const DAY = '2026-12-19';
const project = (id: string, ws = 'ws-a') => ({ id, slug: id, name: id, workspace_id: ws });
const perf = (id: string, p: string, people: string[], extra: Partial<PerformanceEvent> = {}) =>
  ({ id, performed_at: DAY, status: 'confirmed', project: project(p), person_ids: people, ...extra }) as unknown as PerformanceEvent;

describe('perfClashes: the Planner\'s engine read from one performance', () => {
  test('someone of this performance on another project\'s date that day is a clash, one row per person', () => {
    const list = perfClashes(
      'here',
      [perf('here', 'a', ['pau', 'anouk']), perf('there', 'b', ['pau']), perf('third', 'c', ['pau', 'anouk'])],
      [],
      [],
      TZ,
    );
    expect(list).toEqual([
      { personId: 'pau', others: ['there', 'third'], away: false },
      { personId: 'anouk', others: ['third'], away: false },
    ]);
  });

  test('a «voy» on a rehearsal counts; the same project\'s own plan never clashes', () => {
    const rehearsal = {
      id: 'reh',
      kind: 'rehearsal',
      status: 'confirmed',
      starts_at: `${DAY}T00:00:00Z`,
      all_day: true,
      project: project('b'),
      commitments: [{ person_id: 'pau', state: 'going' }],
    } as unknown as DateEvent;
    const own = { ...rehearsal, id: 'own', project: project('a') } as DateEvent;
    expect(perfClashes('here', [perf('here', 'a', ['pau'])], [rehearsal, own], [], TZ)).toEqual([
      { personId: 'pau', others: ['reh'], away: false },
    ]);
  });

  test('away that day: the person\'s own block, and the company\'s closure last', () => {
    const list = perfClashes(
      'here',
      [perf('here', 'a', ['pau'])],
      [],
      [
        { id: 'b1', workspace_id: 'ws-a', person_id: 'pau', starts_on: DAY, ends_on: DAY, certainty: 'unavailable' },
        { id: 'b2', workspace_id: 'ws-a', person_id: null, starts_on: DAY, ends_on: DAY, certainty: 'unavailable' },
      ],
      TZ,
    );
    expect(list).toEqual([
      { personId: 'pau', others: [], away: true },
      { personId: null, others: [], away: true },
    ]);
  });

  test('a maybe is not a clash: a «tentative» block and an unknown roster say nothing', () => {
    expect(
      perfClashes(
        'here',
        [perf('here', 'a', ['pau']), perf('there', 'b', [])],
        [],
        [{ id: 'b1', workspace_id: 'ws-a', person_id: 'pau', starts_on: DAY, ends_on: DAY, certainty: 'tentative' }],
        TZ,
      ),
    ).toEqual([]);
  });

  test('whoever said «no voy» has left that call: no clash for them, read from either side', () => {
    const feed = [
      perf('here', 'a', ['pau', 'anouk'], { commitments: [{ person_id: 'pau', state: 'not_going' }] }),
      perf('there', 'b', ['pau', 'anouk']),
    ];
    expect(perfClashes('here', feed, [], [], TZ).map((c) => c.personId)).toEqual(['anouk']);
    expect(perfClashes('there', feed, [], [], TZ).map((c) => c.personId)).toEqual(['anouk']);
  });

  test('a «no voy» leaves the person\'s own blackout out of it too', () => {
    const feed = [perf('here', 'a', ['pau'], { commitments: [{ person_id: 'pau', state: 'not_going' }] })];
    const away = [{ id: 'b1', workspace_id: 'ws-a', person_id: 'pau', starts_on: DAY, ends_on: DAY, certainty: 'unavailable' as const }];
    expect(perfClashes('here', feed, [], away, TZ)).toEqual([]);
  });

  test('another day, a cancelled date or another performance alone: nothing', () => {
    expect(
      perfClashes(
        'here',
        [
          perf('here', 'a', ['pau']),
          perf('tomorrow', 'b', ['pau'], { performed_at: '2026-12-20' }),
          perf('off', 'c', ['pau'], { status: 'cancelled' }),
        ],
        [],
        [],
        TZ,
      ),
    ).toEqual([]);
  });
});

describe('«Mantener y reconocer»', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('a clash\'s key is who and what holds them: a new event is a new clash', () => {
    const a = clashKey('here', { personId: 'pau', others: ['b', 'a'], away: false });
    expect(a).toBe(clashKey('here', { personId: 'pau', others: ['a', 'b'], away: false }));
    expect(a).not.toBe(clashKey('here', { personId: 'pau', others: ['a', 'b', 'c'], away: false }));
    expect(clashKey('here', { personId: null, others: [], away: true })).toContain('company');
  });

  test('kept for the session, and a broken store just forgets', () => {
    writeAcknowledged(new Set(['k1', 'k2']));
    expect([...readAcknowledged()]).toEqual(['k1', 'k2']);
    sessionStorage.setItem('zerotour:clash-ack', '{not json');
    expect(readAcknowledged().size).toBe(0);
  });
});
