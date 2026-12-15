import { minutesTo } from '$lib/ahora';
import type { DayAgenda } from '$lib/day-agenda';

// Keep the running order's own definition of current, including real ends,
// untimed rows and overlaps. A wrap/curfew closes the current stop.
export function roadCall(agenda: DayAgenda, now: Date) {
  const { points, current, next } = agenda;
  const on = current === null ? null : points[current];
  const ahead = next === null ? null : points[next];
  const closes = on && ahead?.what.of === 'moment' && (ahead.what.key === 'wrap' || ahead.what.key === 'curfew');
  if (ahead?.at && !closes && ahead.from - now.getTime() < 3 * 60 * 60_000) {
    return { point: ahead, at: ahead.at, minutes: minutesTo(ahead.at, now) };
  }
  return on?.at ? { point: on, at: on.at, minutes: 0 } : null;
}

// Open the trip's sheet, where TripTickets owns offline viewing and access.
// Only a ticket in the viewer's name earns the «Mi billete» label.
export function roadTrip(agenda: DayAgenda, me: string | null) {
  const trips = agenda.points.filter((p, i) =>
    !agenda.past[i] && (p.what.of === 'stage' || (p.what.of === 'date' && p.what.kind === 'travel_day')),
  );
  const mine = me && trips.find((p) => p.what.of === 'stage' && p.what.stage.tickets?.some((ticket) => ticket.person_id === me));
  return mine ? { point: mine, ticket: true } : trips.length ? { point: trips[0], ticket: false } : null;
}
