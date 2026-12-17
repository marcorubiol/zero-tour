/**
 * LA AGENDA EN TRES DISTANCIAS (ADR-332 § 4), pure and tested: what the
 * Agenda draws, in a fixed order, from the period's tours (`planTours`).
 * - Ahora: today's full piece (the page's, not here).
 * - «Lo siguiente»: every entry beginning on the next working day.
 * - «Después»: later entries, closures and absences. Only a tour names its days off.
 * What ended before today waits above, for the reader going up (`before`, ADR-340).
 */
import { partFirst, partLast, type PlanEntry, type PlanTour, type PlanTours } from './tour-strip';

export type AgendaLine =
  | { t: 'entry'; key: string; day: string; entry: PlanEntry }
  | { t: 'closed'; key: string; day: string; from: string; to: string }
  | { t: 'away'; key: string; day: string; id: string; from: string; to: string };

export type AwayLine = Extract<AgendaLine, { t: 'away' }>;

export interface AgendaDistances {
  /** Ended before today (only what the list has loaded of the past). */
  before: AgendaLine[];
  /** «Lo siguiente»: the next tour or loose thing; null when nothing comes. */
  next: PlanEntry | null;
  nextEntries: PlanEntry[];
  restDays: string[];
  /** «Después», in time order. */
  after: AgendaLine[];
  /** The absences inside a tour's days, said inside it (by `tourKey`), not as a line of their own. */
  tourAways: Map<string, AwayLine[]>;
}

export interface AgendaDistanceInput {
  plan: PlanTours;
  today: string;
  /** Free runs from today on (`closedGapWindows`): `nights` free days from `from`. */
  gaps?: readonly { from: string; nights: number }[];
  /** The company closed: always said («Cerrado del 24 al 29»). */
  closures?: readonly { id: string; from: string; to: string }[];
  /** A person's absences: only with «Quién falta» on (the page passes [] when off). */
  absences?: readonly { id: string; from: string; to: string }[];
  /** The list's first day: the past it has not loaded (it comes when the reader goes up) is not said. */
  from?: string;
}

/** A tour's own key in the Agenda: what opens it in place and what its absences hang on. */
export const tourKey = (t: PlanTour): string => `${t.key}:${t.first}`;
const entryKey = (e: PlanEntry): string => (e.t === 'tour' ? `t:${e.key}:${e.first}` : e.t === 'leg' ? `l:${e.day}:${e.to ?? ''}` : `s:${e.first}:${e.city ?? ''}:${e.marks[0]?.ref?.id ?? ''}`);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Ties in a day: what describes the time (an absence, a closure, a hole) before what fills it. */
const RANK: Record<AgendaLine['t'], number> = { away: 0, closed: 1, entry: 2 };

/** Only name a free day between tour stops, excluding other work and absences. */
export function tourRestDays(
  tours: readonly PlanTour[],
  gaps: readonly { from: string; nights: number }[],
  absences: readonly { from: string; to: string }[],
): string[] {
  const days: string[] = [];
  for (const { from, nights } of gaps) {
    for (let i = 0; i < nights; i++) {
      const day = addDays(from, i);
      if (tours.some((t) => t.first < day && day < t.last) && !absences.some((a) => a.from <= day && day <= a.to)) days.push(day);
    }
  }
  return days;
}

export function agendaDistances({ plan, today, gaps = [], closures = [], absences = [], from: start = today }: AgendaDistanceInput): AgendaDistances {
  const before: AgendaLine[] = [];
  const future: PlanEntry[] = [];
  const line = (e: PlanEntry): AgendaLine => ({ t: 'entry', key: entryKey(e), day: partFirst(e), entry: e });
  for (const e of plan.entries) {
    const first = partFirst(e);
    const last = partLast(e);
    // A tour that ends today is still running; a loose thing that ends today is the piece's,
    // and its days before today are yesterday's (a rehearsal of yesterday and today).
    if (last > today || (e.t === 'tour' && last === today)) future.push(e);
    else if (last < today && last >= start) before.push(line(e));
    else if (e.t === 'stop' && first < today && last === today) {
      const y = addDays(today, -1);
      if (y >= start) before.push(line({ ...e, last: y, marks: e.marks.filter((m) => m.day < today), trips: e.trips?.filter((l) => l.day < today) }));
    }
  }
  const next = future[0] ?? null;
  // Keep the entire first date together even when several companies are visible.
  const starts = (e: PlanEntry) => partFirst(e) < today ? today : partFirst(e);
  const nextEntries = next ? future.filter((e) => starts(e) === starts(next)) : [];
  const after: AgendaLine[] = future.slice(nextEntries.length).map(line);
  const restDays = tourRestDays(plan.tours, gaps, absences);
  const from = (d: string) => (d < today ? addDays(today, 1) : d);
  const people = absences.filter((a) => a.to > today);
  for (const c of closures) if (c.to > today) after.push({ t: 'closed', key: `c:${c.id}`, day: from(c.from), from: c.from, to: c.to });
  const tourAways = new Map<string, AwayLine[]>();
  for (const a of people) {
    const away: AwayLine = { t: 'away', key: `a:${a.id}`, day: from(a.from), id: a.id, from: a.from, to: a.to };
    // Inside a tour's days, the tour says it (its clash folded, its line open); never a line out of time after it.
    const host = plan.tours.find((t) => t.first <= away.day && a.to <= t.last);
    if (host) tourAways.set(tourKey(host), [...(tourAways.get(tourKey(host)) ?? []), away]);
    else after.push(away);
  }
  after.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : RANK[a.t] - RANK[b.t]));
  return { before, next, nextEntries, restDays, after, tourAways };
}
