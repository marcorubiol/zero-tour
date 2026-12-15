/**
 * The music technical rider in three blocks (236, ADR-349 block 7):
 * Backline · Input list · Stage plot.
 *
 * The backline and the input list are lists on each master rider version
 * (`project_rider_version.backline` / `.input_list`, jsonb arrays, immutable
 * with their version). A performance may vary them for one gig without
 * touching the master (`performance.rider_overrides`): a list present there
 * replaces the master's for that gig only, and a note says what changes in
 * the stage plot. The stage plot itself is a file or a link on the version.
 *
 * The validators are pure and run on both sides: the API refuses a list that
 * does not fit before the base sees it, and the editor cleans what it sends.
 */

import * as v from 'valibot';

export const BACKLINE_PROVIDERS = ['band', 'venue'] as const;
export type BacklineProvider = (typeof BACKLINE_PROVIDERS)[number];

export interface BacklineItem {
  /** Drums, amps, keys…: free text, short. */
  category: string;
  /** What exactly: «Fender Twin Reverb», «Kit 22" + hardware». */
  item: string;
  /** Who brings it: the band or the venue. */
  provided_by: BacklineProvider;
  notes: string;
}

export interface InputChannel {
  /** Channel number on the desk, 1..128. */
  channel: number;
  /** What comes in: «Kick in», «Voz Marta». */
  source: string;
  /** The mic or DI: «Beta 91A», «DI activa». */
  mic: string;
  /** An insert on the channel: «Comp», «Gate». */
  insert: string;
  /** 48V phantom power. */
  phantom: boolean;
  /** The monitor mix it goes to: «Mon 1-2». */
  monitor: string;
  notes: string;
}

export interface RiderOverrides {
  backline?: BacklineItem[];
  input_list?: InputChannel[];
  stage_plot_note?: string;
}

/** The limits the base holds too (200 rows, 64 KB per list). */
export const RIDER_LIST_MAX = 200;
const SHORT = 120;
const NOTE = 500;

const text = (max: number) => v.optional(v.pipe(v.string(), v.trim(), v.maxLength(max)), '');

export const BacklineItemSchema = v.object({
  category: text(SHORT),
  item: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(SHORT)),
  provided_by: v.optional(v.picklist(BACKLINE_PROVIDERS), 'band'),
  notes: text(NOTE),
});

export const InputChannelSchema = v.object({
  channel: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(128)),
  source: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(SHORT)),
  mic: text(SHORT),
  insert: text(SHORT),
  phantom: v.optional(v.boolean(), false),
  monitor: text(SHORT),
  notes: text(NOTE),
});

/** A backline: up to 200 pieces, each with what it is. */
export const BacklineSchema = v.pipe(v.array(BacklineItemSchema), v.maxLength(RIDER_LIST_MAX));

/** An input list: up to 200 channels, each number once. */
export const InputListSchema = v.pipe(
  v.array(InputChannelSchema),
  v.maxLength(RIDER_LIST_MAX),
  v.check((rows) => new Set(rows.map((r) => r.channel)).size === rows.length, 'duplicate_channel'),
);

export const RiderOverridesSchema = v.object({
  backline: v.optional(BacklineSchema),
  input_list: v.optional(InputListSchema),
  stage_plot_note: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(1000))),
});

export type RiderListIssue = { index: number | null; field: string; message: string };

function issuesOf(issues: readonly v.BaseIssue<unknown>[]): RiderListIssue[] {
  return issues.map((i) => {
    const path = i.path ?? [];
    const first = path[0]?.key;
    const index = typeof first === 'number' ? first : null;
    const field = path
      .slice(index === null ? 0 : 1)
      .map((p) => String(p.key))
      .join('.');
    return { index, field, message: i.message };
  });
}

/** A backline as it can be saved, or why not. */
export function validateBackline(raw: unknown): { ok: true; value: BacklineItem[] } | { ok: false; issues: RiderListIssue[] } {
  const parsed = v.safeParse(BacklineSchema, raw);
  return parsed.success ? { ok: true, value: parsed.output } : { ok: false, issues: issuesOf(parsed.issues) };
}

/** An input list as it can be saved, sorted by channel, or why not. */
export function validateInputList(raw: unknown): { ok: true; value: InputChannel[] } | { ok: false; issues: RiderListIssue[] } {
  const parsed = v.safeParse(InputListSchema, raw);
  if (!parsed.success) return { ok: false, issues: issuesOf(parsed.issues) };
  return { ok: true, value: [...parsed.output].sort((a, b) => a.channel - b.channel) };
}

/** An editor's backline row: kept when it says what it is; the empty rows the form leaves are dropped. */
export function cleanBackline(rows: readonly Partial<BacklineItem>[]): BacklineItem[] {
  return rows
    .map((r) => ({
      category: (r.category ?? '').trim(),
      item: (r.item ?? '').trim(),
      provided_by: r.provided_by === 'venue' ? ('venue' as const) : ('band' as const),
      notes: (r.notes ?? '').trim(),
    }))
    .filter((r) => r.item !== '');
}

/** An editor's channel row: kept when it has a source; numbered in order where the number is missing. */
export function cleanInputList(rows: readonly Partial<InputChannel>[]): InputChannel[] {
  const out: InputChannel[] = [];
  const used = new Set<number>();
  for (const r of rows) {
    const source = (r.source ?? '').trim();
    if (!source) continue;
    let channel = Number.isInteger(r.channel) && (r.channel as number) >= 1 ? (r.channel as number) : 0;
    if (!channel || used.has(channel)) {
      channel = 1;
      while (used.has(channel)) channel += 1;
    }
    used.add(channel);
    out.push({
      channel,
      source,
      mic: (r.mic ?? '').trim(),
      insert: (r.insert ?? '').trim(),
      phantom: r.phantom === true,
      monitor: (r.monitor ?? '').trim(),
      notes: (r.notes ?? '').trim(),
    });
  }
  return out.sort((a, b) => a.channel - b.channel);
}

/** A stored list read defensively: whatever is not a valid row is skipped, never thrown. */
export function readBackline(raw: unknown): BacklineItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row) => {
    const parsed = v.safeParse(BacklineItemSchema, row);
    return parsed.success ? [parsed.output] : [];
  });
}

export function readInputList(raw: unknown): InputChannel[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((row) => {
      const parsed = v.safeParse(InputChannelSchema, row);
      return parsed.success ? [parsed.output] : [];
    })
    .sort((a, b) => a.channel - b.channel);
}

export function readOverrides(raw: unknown): RiderOverrides {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: RiderOverrides = {};
  if (Array.isArray(r.backline)) out.backline = readBackline(r.backline);
  if (Array.isArray(r.input_list)) out.input_list = readInputList(r.input_list);
  if (typeof r.stage_plot_note === 'string' && r.stage_plot_note.trim()) out.stage_plot_note = r.stage_plot_note.trim();
  return out;
}

/** What this gig uses: its own list where it varied one, the master's otherwise. */
export function effectiveRider(
  master: { backline?: unknown; input_list?: unknown } | null,
  overrides: RiderOverrides,
): { backline: BacklineItem[]; input_list: InputChannel[]; backlineVaried: boolean; inputVaried: boolean } {
  return {
    backline: overrides.backline ?? readBackline(master?.backline),
    input_list: overrides.input_list ?? readInputList(master?.input_list),
    backlineVaried: overrides.backline !== undefined,
    inputVaried: overrides.input_list !== undefined,
  };
}
