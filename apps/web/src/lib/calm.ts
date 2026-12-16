/**
 * CALMA COMO FOCO (ADR-139 § 5). Calm is not a grey over the page: it is
 * another composition of each lens, «what is yours today», in one column.
 * It hides, it never dims; whatever it hides is said in one line that opens
 * it (`CalmLine`), so nothing is denied and the counters never lie.
 *
 * This table is the one place that says what each lens keeps. The pages ask
 * it (`shows`) instead of each deciding on its own, the help text describes
 * it, and the unit test pins it. The normal mode is every block: unchanged.
 */

import type { PulseNext } from './pulse';
import type { DayAgenda } from './day-agenda';
import type { StatusFamily } from './performance';

export type CalmLens = 'desk' | 'planner' | 'conversations' | 'books';

/** Every block a lens draws in its normal mode, and whether calm keeps it. */
export const CALM_FOCUS = {
  // Hoy keeps one appointment. The full agenda and the other days wait
  // behind the same CalmLine as the rest of the desk.
  desk: {
    day: true,
    /** «Coming up», the day tiles. */
    coming: false,
    /** The tile's amber dot, «Falta algo» (ADR-211 § 3, like «Te espera»'s rows). */
    coming_missing: false,
    /** «Te espera», one pill per kind and its figure (S8: outside calm). */
    waiting_pills: false,
    /** «Te espera», the rows under the pills. */
    waiting_rows: false,
    /** On a desktop: the season's doors and what changed (ADR-202 § 15). */
    season: false,
    changed: false,
  },
  planner: {
    /** «N por decidir»: a call to make is not noise (ADR-095). */
    decide: true,
    /** Confirmed rows on the paper. */
    confirmed: true,
    /** Options, proposals, released nights: off the paper, counted in the line. */
    options: false,
    /** Unavailability bands and lanes (a clash with one still shows). */
    blackouts: false,
    /** The census strip: one sentence instead. */
    census: false,
    /** Hide the switcher while keeping the chosen drawing and day (ADR-349). */
    views: false,
    /** The Agenda's margin: the steps and my notes (a call to decide stays). */
    margin: false,
  },
  conversations: {
    /** «Te toca»: the replies and the steps due. */
    due: true,
    /** «Añadir conversación» stays where it is. */
    add: true,
    /** Temperature, season, cold, last mailout. */
    sales: false,
    /** The table. */
    list: false,
    /** The team's threads. */
    threads: false,
  },
  books: {
    /** «Me deben» and «Tengo que facturar» stay (K1, S8): what asks for a hand. */
    attention: true,
    /** «Debo», what is owed to the team. */
    debts: false,
    /** «Ha quedado» and the result per tour and show. */
    result: false,
    /** The book itself. */
    ledger: false,
  },
} as const satisfies Record<CalmLens, Record<string, boolean>>;

export type CalmBlock<L extends CalmLens> = keyof (typeof CALM_FOCUS)[L];

/** Whether a lens draws a block: always outside calm, the table's word inside. */
export function shows<L extends CalmLens>(lens: L, block: CalmBlock<L>, calm: boolean): boolean {
  return !calm || (CALM_FOCUS[lens][block] as boolean);
}

// Keep Hoy's chronological order across both feeds. A rest day is not a call.
export function nextCalmAppointment(coming: readonly PulseNext[], today: string): PulseNext | null {
  return coming.find(({ day, ref, word }) =>
    day > today && ref.family === 'confirmed' && !(word.of === 'kind' && word.key === 'day_off')
  ) ?? null;
}

/** The next call, even when it is still hours away. On a gig day the
 * journey is a shortcut alongside the sheet. A final wrap or curfew
 * marks the end of the current stop, as on the normal card. */
export function calmAppointment(agenda: DayAgenda | null) {
  if (!agenda) return null;
  const { points, current, next, focus } = agenda;
  const ahead = next === null ? null : points[next];
  const stop = focus === null ? null : points[focus];
  if (current !== null && ahead?.what.of === 'moment' && (ahead.what.key === 'wrap' || ahead.what.key === 'curfew')) {
    return points[current];
  }
  const point = ahead ?? stop;
  if (point?.what.of === 'stage' || (point?.what.of === 'date' && point.what.kind === 'travel_day')) {
    return points.find((p, i) => p.ref.of === 'performance' && !agenda.past[i]) ?? point;
  }
  return point;
}

/** The Planner's facts line in calm: one sentence, the census said once. */
export interface PlannerCalmFacts {
  /** Confirmed in the window, when the view counts one (Season, Month). */
  confirmed: number | null;
  /** Options in the window: off the paper, so the line says how many. */
  options: number | null;
}

/**
 * What the Planner says about its window in calm. The Month counts a
 * bounded window (the month on screen), so it says both figures; the Day, the Agenda and
 * the Board count nothing (a view counts what it draws, or nothing), so they
 * only say that the options wait outside.
 */
export function plannerCalmFacts(
  view: 'day' | 'agenda' | 'month' | 'board' | 'season',
  stats: { confirmed: number; holds: number },
): PlannerCalmFacts {
  if (view === 'month' || view === 'season') return { confirmed: stats.confirmed, options: stats.holds };
  return { confirmed: null, options: null };
}

/**
 * THE RAIL IN CALM (enmienda a ADR-096 § 5, Marco 2026-10-20). The rail is
 * not a lens, so it is not in the table: it has one block that calm thins.
 * «Siguiente» names only what is confirmed; a hold, a proposal or a
 * tentative date waits outside calm, as it does off the Planner's paper. The
 * family is the one the Planner already draws by (`performanceStatusFamily`,
 * `dateStatusFamily`), so the two cannot disagree about what «confirmed» is.
 * «Ahora» is a fact about the present and calm does not touch it.
 */
export function railNextShows(family: StatusFamily, calm: boolean): boolean {
  return !calm || family === 'confirmed';
}
