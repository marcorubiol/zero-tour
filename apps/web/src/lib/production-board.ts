/**
 * Pure builder for the cross-company «Por cerrar» production board inside
 * Planner Agenda. Uses `missingSoon` and `manualOpenSoon` from `$lib/record-missing`
 * so the board and each performance's Ficha always share one single source of truth.
 */
import { addDaysIso } from './planner';
import { isUrgentMissing, isUrgentThing, manualOpenSoon, missingSoon, type MissingRow, type PerformanceMissing } from './record-missing';
import type { Preparation } from './preparation';
import type { ProjectIdentity } from './utils/identity';
import type { ProductionMissingPill, ProductionRowVM } from './components/planner/ProductionBoard.svelte';

export interface ProductionPerfInput extends MissingRow {
  id: string;
  slug: string | null;
  project: (ProjectIdentity & { id?: string }) | null;
}

export interface ProductionOpenItem {
  text: string;
  urgent: boolean;
  due: string;
}

export interface ProductionOpenResult {
  noTime: boolean;
  items: ProductionOpenItem[];
}

export interface ProductionBoardContext {
  todayIso: string;
  horizonDays: number;
  preparationOf: (projectId: string | undefined) => Preparation | undefined;
  missingWord: (kind: Exclude<PerformanceMissing['kind'], 'no_time'>) => string;
  noHourWord: string;
  dayKeyOf: (perf: ProductionPerfInput) => string;
  dayLabelOf: (day: string) => string;
  whenLabelOf: (day: string) => string;
  hrefOf: (perf: ProductionPerfInput) => string | null;
  spaceNameOf: (perf: ProductionPerfInput) => string | null;
  placeOf: (perf: ProductionPerfInput) => { city: string; venue: string };
  timeOf: (perf: ProductionPerfInput) => string | null;
}

/** What a performance still has open within `horizonDays` (defaults to 14). */
export function performanceOpenItems(
  perf: MissingRow,
  todayIso: string,
  list: Preparation | undefined,
  missingWord: (kind: Exclude<PerformanceMissing['kind'], 'no_time'>) => string,
  horizonDays?: number,
): ProductionOpenResult {
  const day = perf.performed_at.slice(0, 10);
  const open = missingSoon(perf, todayIso, list, horizonDays);
  return {
    noTime: open.some((m) => m.kind === 'no_time'),
    items: [
      ...open
        .filter((m): m is Exclude<PerformanceMissing, { kind: 'no_time' }> => m.kind !== 'no_time')
        .map((m) => ({
          text: missingWord(m.kind),
          urgent: isUrgentMissing(m, { day, today: todayIso, list }),
          due: m.kind === 'hold_deadline' ? m.day : day,
        })),
      ...manualOpenSoon(perf, todayIso, list, horizonDays).map((m) => ({
        text: m.name,
        urgent: isUrgentThing(m.id, day, todayIso, list),
        due: day,
      })),
    ],
  };
}

/** Count upcoming non-cancelled performances with at least one open item within `horizonDays`. */
export function countProductionOpen(
  perfs: readonly ProductionPerfInput[],
  ctx: Pick<ProductionBoardContext, 'todayIso' | 'horizonDays' | 'preparationOf' | 'missingWord' | 'dayKeyOf'>,
): number {
  const limit = addDaysIso(ctx.todayIso, ctx.horizonDays);
  let count = 0;
  for (const p of perfs) {
    if (p.status === 'cancelled') continue;
    const day = ctx.dayKeyOf(p);
    if (day < ctx.todayIso || day > limit) continue;
    const open = performanceOpenItems(p, ctx.todayIso, ctx.preparationOf(p.project?.id), ctx.missingWord, ctx.horizonDays);
    if (open.noTime || open.items.length > 0) count++;
  }
  return count;
}

/** Build urgency-first, date-ascending rows for `ProductionBoard`. */
export function buildProductionRows(
  perfs: readonly ProductionPerfInput[],
  ctx: ProductionBoardContext,
): ProductionRowVM[] {
  const limit = addDaysIso(ctx.todayIso, ctx.horizonDays);
  const out: ProductionRowVM[] = [];
  for (const p of perfs) {
    if (p.status === 'cancelled') continue;
    const day = ctx.dayKeyOf(p);
    if (day < ctx.todayIso || day > limit) continue;
    const open = performanceOpenItems(p, ctx.todayIso, ctx.preparationOf(p.project?.id), ctx.missingWord, ctx.horizonDays);
    if (!open.noTime && open.items.length === 0) continue;
    const missing: ProductionMissingPill[] = [
      ...(open.noTime ? [{ text: ctx.noHourWord, urgent: false }] : []),
      ...open.items.map((it) => ({ text: it.text, urgent: it.urgent })),
    ];
    const hasUrgent = missing.some((m) => m.urgent);
    const { city, venue } = ctx.placeOf(p);
    out.push({
      id: p.id,
      day,
      dayLabel: ctx.dayLabelOf(day),
      whenLabel: ctx.whenLabelOf(day),
      href: ctx.hrefOf(p),
      project: p.project,
      spaceName: ctx.spaceNameOf(p),
      city,
      venue,
      time: ctx.timeOf(p),
      missing,
      hasUrgent,
    });
  }
  return out.sort((a, b) => Number(b.hasUrgent) - Number(a.hasUrgent) || a.day.localeCompare(b.day));
}
