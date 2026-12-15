/**
 * THE CLASH ON A PERFORMANCE'S FICHA (ADR-349, block 4): who of its people is
 * also somewhere else that day, or wrote the day down as away, said once and
 * resolved in one step (retire, replace, move, or keep it knowingly).
 *
 * The engine is the Planner's (`plannerConflicts`, ADR-072 § 1): the same
 * rosters, «voy» and blackouts, the same rule (a shared PERSON, never two
 * dates that merely coincide). Here it is read from one performance's side:
 *
 *   - `people`   this performance and another event share someone;
 *   - `blackout` someone of it (or the whole company) is away that day.
 *
 * Only the firm ones: «possible» (a roster nobody entered) is a missing fact,
 * not a clash, and an option's concurrence is the decisions queue's.
 *
 * Someone who said «no voy» here has left this call (`retired`): their other
 * date is no longer this one's clash, whatever the project's cast says.
 *
 * Pure: the record fetches, this reads.
 */

import { fetchJSON } from '$lib/api';
import { plannerConflicts, type DateEvent, type PerformanceEvent } from '$lib/month-events';
import { addDaysIso, type BlackoutInput } from '$lib/planner';

/** What the engine reads around one day: everything the reader sees that day, with rosters and «voy». */
export interface ClashFeed {
  performances: PerformanceEvent[];
  dates: DateEvent[];
  blackouts: BlackoutInput[];
}

/** A feed that cannot be read says nothing (no clash), never an error on the ficha. */
async function soft<T>(read: Promise<{ items?: T[] } | null | undefined>): Promise<T[]> {
  try {
    return (await read)?.items ?? [];
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    return [];
  }
}

/**
 * The day's feed, the Planner's own reads narrowed to `day`: performances
 * with their rosters (`?rosters=1`), dates a day either side (a timed date
 * is bucketed into its venue's day), and who is away.
 */
export async function clashFeed(day: string, signal?: AbortSignal): Promise<ClashFeed> {
  const [performances, dates, blackouts] = await Promise.all([
    soft(fetchJSON<{ items: PerformanceEvent[] }>(`/api/performances?status=any&rosters=1&from=${day}&to=${day}&limit=200`, signal)),
    soft(fetchJSON<{ items: DateEvent[] }>(`/api/dates?from=${addDaysIso(day, -1)}&to=${addDaysIso(day, 1)}&limit=200`, signal)),
    soft(fetchJSON<{ items: BlackoutInput[] }>(`/api/availability?from=${day}&to=${day}&limit=500`, signal)),
  ]);
  return { performances, dates, blackouts };
}

/** One person in two places (or away), from this performance's side. */
export interface PersonClash {
  /** Who; null when the whole company is closed that day. */
  personId: string | null;
  /** The other events that hold them that day (ids), in feed order. */
  others: string[];
  /** Away that day (their own blackout, or the company's). */
  away: boolean;
}

/**
 * The firm clashes of `perfId`, one per person, the people's first and the
 * company's closure last. `retired` is whoever said «no voy» on this
 * performance: they no longer clash here.
 */
export function perfClashes(
  perfId: string,
  performances: readonly PerformanceEvent[],
  dates: readonly DateEvent[],
  blackouts: BlackoutInput[],
  tz: string,
  retired: ReadonlySet<string> = new Set(),
): PersonClash[] {
  const { conflicts } = plannerConflicts(performances, dates, blackouts, tz);
  const byPerson = new Map<string, PersonClash>();
  let company: PersonClash | null = null;
  const entry = (personId: string): PersonClash => {
    let row = byPerson.get(personId);
    if (!row) {
      row = { personId, others: [], away: false };
      byPerson.set(personId, row);
    }
    return row;
  };
  for (const c of conflicts) {
    if (!c.event_ids.includes(perfId)) continue;
    if (c.severity === 'people') {
      const other = c.event_ids.find((id) => id !== perfId);
      if (!other) continue;
      for (const personId of c.person_ids) {
        if (retired.has(personId)) continue;
        const row = entry(personId);
        if (!row.others.includes(other)) row.others.push(other);
      }
    } else if (c.severity === 'blackout') {
      if (c.person_ids.length === 0) {
        company ??= { personId: null, others: [], away: true };
        continue;
      }
      for (const personId of c.person_ids) {
        if (retired.has(personId)) continue;
        entry(personId).away = true;
      }
    }
  }
  return [...byPerson.values(), ...(company ? [company] : [])];
}

/** A clash's identity for «Mantener y reconocer»: who, and what holds them. A new event is a new clash. */
export function clashKey(perfId: string, clash: PersonClash): string {
  return [perfId, clash.personId ?? 'company', clash.away ? 'away' : '', ...[...clash.others].sort()].join('|');
}

const ACK_STORE = 'zerotour:clash-ack';

/**
 * The clashes kept knowingly in this session (ADR-349 § 4: «Mantener y
 * reconocer» never blocks the work and never writes to the plan). Session
 * storage, behind a try: a private window or blocked storage just forgets.
 */
export function readAcknowledged(): Set<string> {
  try {
    const raw = sessionStorage.getItem(ACK_STORE);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function writeAcknowledged(keys: ReadonlySet<string>): void {
  try {
    sessionStorage.setItem(ACK_STORE, JSON.stringify([...keys]));
  } catch {
    /* Forgotten, not broken: the clash is said again next time. */
  }
}
