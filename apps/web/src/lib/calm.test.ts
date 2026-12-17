import { describe, expect, it } from 'vitest';
import { upcoming } from './pulse';
import { dayAgenda } from './day-agenda';
import { DEV_MORNING, DEV_TODAY, DEV_TZ, packedTourGig, tripWithHour, upcomingDates, upcomingPerfs } from './dev/cards-fixtures';
import { CALM_FOCUS, calmAppointment, nextCalmAppointment, plannerCalmFacts, railNextShows, shows, type CalmLens } from './calm';

describe('calm as focus (ADR-139 § 5): what each lens keeps', () => {
  it('outside calm every block of every lens is drawn: the normal mode does not change', () => {
    for (const lens of Object.keys(CALM_FOCUS) as CalmLens[])
      for (const block of Object.keys(CALM_FOCUS[lens]))
        expect(shows(lens, block as never, false), `${lens}.${block}`).toBe(true);
  });

  it('Hoy keeps only the day in calm, including when it points to the next performance', () => {
    const kept = Object.entries(CALM_FOCUS.desk).filter(([, v]) => v).map(([k]) => k);
    expect(kept).toEqual(['day']);
  });

  it('keeps the timed departure before the stage call, unless the viewer is not travelling', () => {
    const input = { performances: [packedTourGig()], dates: [tripWithHour()], viewerTz: DEV_TZ };
    const agenda = dayAgenda(input, DEV_TODAY, DEV_MORNING);
    expect(calmAppointment(agenda)?.ref.id).toBe(input.dates[0].id);
    const dates = [{ ...tripWithHour(), commitments: [{ person_id: 'p', state: 'not_going' as const }] }];
    expect(calmAppointment(dayAgenda({ ...input, dates, me: 'p' }, DEV_TODAY, DEV_MORNING))?.ref.id).toBe(input.performances[0].id);
    const trip = dayAgenda({ ...input, performances: [] }, DEV_TODAY, DEV_MORNING);
    expect(calmAppointment(trip)?.ref.id).toBe(input.dates[0].id);
    expect(calmAppointment(null)).toBeNull();
  });

  it('keeps the first confirmed appointment across dates and performances', () => {
    const rehearsal = { ...upcomingDates()[1], starts_at: '2026-12-01T09:00:00Z' };
    const dates = [rehearsal, { ...rehearsal, id: 'option', status: 'tentative' as const, starts_at: '2026-12-01T08:00:00Z' }];
    const coming = upcoming({ performances: upcomingPerfs(), dates, viewerTz: DEV_TZ }, DEV_MORNING, Infinity);
    expect(nextCalmAppointment(coming, DEV_TODAY)?.ref.id).toBe(rehearsal.id);
    expect(nextCalmAppointment(coming, '2026-12-01')?.ref.id).toBe(upcomingPerfs()[0].id);
  });

  it('the Planner keeps what is confirmed and what you have to decide; options, bands and lists fold', () => {
    expect(shows('planner', 'decide', true)).toBe(true);
    expect(shows('planner', 'confirmed', true)).toBe(true);
    for (const b of ['options', 'blackouts', 'census', 'views', 'margin'] as const)
      expect(shows('planner', b, true), b).toBe(false);
  });

  it('Conversaciones keeps «Te toca» and the way to add one; Cuentas one figure and «Pide atención»', () => {
    expect(Object.entries(CALM_FOCUS.conversations).filter(([, v]) => v).map(([k]) => k)).toEqual(['due', 'add']);
    expect(Object.entries(CALM_FOCUS.books).filter(([, v]) => v).map(([k]) => k)).toEqual(['attention']);
  });

  it('every lens keeps something and folds something: calm is never empty, never a no-op', () => {
    for (const lens of Object.keys(CALM_FOCUS) as CalmLens[]) {
      const values = Object.values(CALM_FOCUS[lens]) as boolean[];
      expect(values.some(Boolean), lens).toBe(true);
      expect(values.some((v) => !v), lens).toBe(true);
    }
  });

  it('the Planner line counts a bounded window and only names a growing one', () => {
    const stats = { confirmed: 4, holds: 3 };
    expect(plannerCalmFacts('month', stats)).toEqual({ confirmed: 4, options: 3 });
    for (const v of ['day', 'agenda', 'board'] as const)
      expect(plannerCalmFacts(v, stats)).toEqual({ confirmed: null, options: null });
  });

  it('the rail\'s «Siguiente» keeps only what is confirmed in calm, and everything outside it', () => {
    for (const f of ['confirmed', 'hold', 'proposed', 'released'] as const)
      expect(railNextShows(f, false), f).toBe(true);
    expect(railNextShows('confirmed', true)).toBe(true);
    for (const f of ['hold', 'proposed', 'released'] as const) expect(railNextShows(f, true), f).toBe(false);
  });
});
