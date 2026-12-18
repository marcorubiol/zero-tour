/**
 * THE SELECTOR AT THE TOP (S10, ADR-281): «cia demo · Todo ▾». What you see,
 * said in the frame, always, and changed from there: the company and then its
 * shows, under each show its tours, and your personal space. It writes the
 * same pins the palette's «ver solo» writes (ADR-202 § 13), so the four lenses
 * follow it, creating takes its space (S5) and Ajustes opens its space.
 *
 * Pure: the rows and the trigger's two words, from the nav caches. The
 * component draws them; the layout owns the pins.
 *
 * A COMPANY is a team space or any space with shows. The signup RPC writes
 * every space as `personal` (a company made through the app is one too), so
 * the kind alone would call Cia Demo «personal»; a space with shows is where
 * a company works. The rest are «Personal».
 */
import type { NavLine, NavProject, NavWorkspace } from './nav';
import { parsePin, projectPin, linePin, spacePin } from './stores/pins.svelte';
import { markText, spaceName } from './utils/identity';

export type PickerKind = 'all' | 'space' | 'project' | 'line' | 'personal' | 'custom';

export interface PickerRow {
  /** Stable key for the list. */
  key: string;
  kind: PickerKind;
  /** The words of the row: a company's, a show's, a tour's name; empty when
      the component says it: «Todo» (`all`) and «Personal» (your own space). */
  label: string;
  /** What choosing it sets: the pins. */
  pins: string[];
  /** 0 the company or «Todo», 1 a show, 2 a tour under it. */
  level: 0 | 1 | 2;
  /** A show's own mark: its accent, monogram and icon (a tour goes without). */
  mark?: PickerMark;
  /** The space it lives in, for the trigger's first word. */
  spaceId?: string;
}

/** A show's cell in the trigger: its accent and its letters, resolved. */
export interface PickerMark {
  accent: string;
  initials: string;
  icon?: string | null;
  markMode?: string | null;
  markUrl?: string | null;
  markStyle?: string | null;
  slug: string;
  name: string;
}

export interface PickerTrigger {
  /** The company's name, lowercase (`spaceName`), or null when it says none
      (several companies at once, Personal). */
  company: string | null;
  /** The show, the tour, the space; empty when the component says it
      («Todo» when `all`, «Personal» otherwise). */
  what: string;
  /** Whether it says «Todo»: nothing narrowed inside the company. */
  all: boolean;
  /** THE DOUBLE MONOGRAM (ADR-306): the show cells drawn after the company's,
      0 to 2. A tour draws its show's; a set of shows, its first two. */
  marks: PickerMark[];
  /** Shows past the two drawn: «+N». */
  rest: number;
  /** Whether the island's chip needs words beside the cells. One show, or a
      set of shows, is said by its cells alone; a tour, «Todo», «Personal»
      and any other combination need their words. */
  words: boolean;
}

/** A show's cell: its own mark, or the faint one the list draws without it. */
function showMark(p: NavProject): PickerMark {
  return {
    accent: p.mark?.accent ?? 'var(--text-faint)',
    initials: markText({ initials: p.mark?.initials, name: p.name }),
    ...(p.mark?.icon ? { icon: p.mark.icon } : {}),
    ...(p.mark?.markMode ? { markMode: p.mark.markMode } : {}),
    ...(p.mark?.markUrl ? { markUrl: p.mark.markUrl } : {}),
    ...(p.mark?.markStyle ? { markStyle: p.mark.markStyle } : {}),
    slug: p.slug,
    name: p.name,
  };
}

const SHOWN = 2;

/**
 * The spaces that are a company: a team, one with shows, or one you are in
 * but do not own (a member who sees no show yet is still in a company, not in
 * their personal space; Neon B4).
 */
export function companySpaces<W extends Pick<NavWorkspace, 'id' | 'kind' | 'my_role'>>(
  workspaces: readonly W[],
  projects: readonly Pick<NavProject, 'workspaceId'>[],
): W[] {
  const withShows = new Set(projects.map((p) => p.workspaceId));
  return workspaces.filter((w) => w.kind === 'team' || withShows.has(w.id) || (!!w.my_role && w.my_role !== 'owner'));
}

const TOUR = 'tour';

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/**
 * The rows, in order: «Todo»; each company (its own row only when there are
 * several), its shows and, under each, its tours; then the personal spaces.
 */
export function pickerRows(
  workspaces: readonly NavWorkspace[],
  projects: readonly NavProject[],
  lines: readonly NavLine[],
): PickerRow[] {
  const companies = companySpaces(workspaces, projects);
  const companyIds = new Set(companies.map((w) => w.id));
  const rows: PickerRow[] = [{ key: 'all', kind: 'all', label: '', pins: [], level: 0 }];
  for (const w of companies) {
    if (companies.length > 1) {
      rows.push({ key: `s:${w.slug}`, kind: 'space', label: spaceName(w.name), pins: [spacePin(w.slug)], level: 0, spaceId: w.id });
    }
    for (const p of projects.filter((x) => x.workspaceId === w.id && x.status !== 'archived')) {
      rows.push({ key: `p:${p.id}`, kind: 'project', label: p.name, pins: [projectPin(p.id)], level: 1, mark: showMark(p), spaceId: w.id });
      for (const l of lines.filter((x) => x.projectId === p.id && x.kind === TOUR)) {
        rows.push({ key: `l:${l.id}`, kind: 'line', label: l.name, pins: [linePin(l.id)], level: 2, spaceId: w.id });
      }
    }
  }
  // Your own space says «Personal» (the component's word: label empty); any
  // other space without shows, its name.
  let own = false;
  for (const w of workspaces.filter((x) => !companyIds.has(x.id))) {
    const mine = !own && w.kind === 'personal' && (w.my_role ?? 'owner') === 'owner';
    if (mine) own = true;
    rows.push({ key: `s:${w.slug}`, kind: 'personal', label: mine ? '' : spaceName(w.name), pins: [spacePin(w.slug)], level: 0, spaceId: w.id });
  }
  return rows;
}

/**
 * The row the pins are on, or null when they are a combination the rows do
 * not hold (a person, two shows: built in the palette). With one company,
 * that company's own pin reads as «Todo»: it is the same view but for your
 * personal space.
 */
export function pickedRow(rows: readonly PickerRow[], pins: readonly string[], workspaces: readonly NavWorkspace[], projects: readonly NavProject[]): PickerRow | null {
  const exact = rows.find((r) => sameSet(r.pins, pins));
  if (exact) return exact;
  const companies = companySpaces(workspaces, projects);
  if (companies.length === 1 && pins.length === 1 && pins[0] === spacePin(companies[0].slug)) {
    return rows.find((r) => r.kind === 'all') ?? null;
  }
  return null;
}

/**
 * What the trigger says. `custom` is the label of a combination the rows do
 * not hold (`scopePillLabel`, «Txema Muñoz +1»).
 */
export function pickerTrigger(
  pins: readonly string[],
  workspaces: readonly NavWorkspace[],
  projects: readonly NavProject[],
  lines: readonly NavLine[],
  custom: string,
): PickerTrigger {
  const rows = pickerRows(workspaces, projects, lines);
  const companies = companySpaces(workspaces, projects);
  const only = companies.length === 1 ? spaceName(companies[0].name) : null;
  const row = pickedRow(rows, pins, workspaces, projects);
  const nameOf = (id?: string) => {
    const w = workspaces.find((x) => x.id === id);
    return w ? spaceName(w.name) : null;
  };
  const said = { marks: [] as PickerMark[], rest: 0, words: true };
  if (!row) {
    // A combination: the company when every container is in one.
    const ids = new Set<string>();
    const shows: NavProject[] = [];
    let onlyShows = pins.length > 0;
    for (const pin of pins) {
      const { kind, key } = parsePin(pin);
      if (kind === 'space') {
        const w = workspaces.find((x) => x.slug === key);
        if (w) ids.add(w.id);
      } else if (kind === 'project') {
        const p = projects.find((x) => x.id === key);
        if (p) {
          ids.add(p.workspaceId);
          shows.push(p);
        }
      } else if (kind === 'line') {
        const l = lines.find((x) => x.id === key);
        if (l) ids.add(l.workspaceId);
      }
      if (kind !== 'project' || !projects.some((x) => x.id === key)) onlyShows = false;
    }
    const company = ids.size === 1 ? nameOf([...ids][0]) : ids.size === 0 ? only : null;
    // Shows and nothing else: their cells say it, the first two and «+N».
    if (onlyShows) {
      return { company, what: custom, all: false, marks: shows.slice(0, SHOWN).map(showMark), rest: Math.max(0, shows.length - SHOWN), words: false };
    }
    return { company, what: custom, all: false, ...said };
  }
  if (row.kind === 'all') return { company: only, what: '', all: true, ...said };
  if (row.kind === 'space') return { company: row.label, what: '', all: true, ...said };
  if (row.kind === 'personal') return { company: null, what: row.label, all: false, ...said };
  const company = nameOf(row.spaceId);
  if (row.kind === 'project') {
    const p = projects.find((x) => `p:${x.id}` === row.key);
    if (p) return { company, what: row.label, all: false, marks: [showMark(p)], rest: 0, words: false };
  }
  if (row.kind === 'line') {
    // A tour wears its show's cell and says its own name.
    const l = lines.find((x) => `l:${x.id}` === row.key);
    const p = l && projects.find((x) => x.id === l.projectId);
    if (p) return { company, what: row.label, all: false, marks: [showMark(p)], rest: 0, words: true };
  }
  return { company, what: row.label, all: false, ...said };
}

/**
 * Where something new goes when nothing says otherwise (S5): the one space
 * the view is on, else the company, never the empty personal space a signup
 * leaves (the team does not see it). Ids in the order given.
 */
export function defaultCreateSpace(
  inView: readonly string[],
  workspaces: readonly NavWorkspace[],
  projects: readonly NavProject[],
): string | null {
  if (inView.length === 1) return inView[0];
  const companies = companySpaces(workspaces, projects);
  return companies[0]?.id ?? workspaces[0]?.id ?? null;
}

/**
 * What choosing a row writes, or null when nothing changes. «Todo» always
 * clears: with one company its own pin reads as «Todo» (`pickedRow`), and an
 * old link with that pin must still be undone from here (review B1).
 */
export function pickPins(row: PickerRow, picked: PickerRow | null, pins: readonly string[]): string[] | null {
  if (row.kind === 'all') return pins.length > 0 ? [] : null;
  return picked?.key === row.key ? null : [...row.pins];
}

export interface PickerLineItem {
  key: string;
  id: string;
  pin: string;
  label: string;
}

export interface PickerShowGroup {
  key: string;
  id: string;
  pin: string;
  label: string;
  mark: PickerMark;
  spaceId: string;
  lines: PickerLineItem[];
}

export interface PickerGroup {
  key: string;
  kind: 'space' | 'personal';
  spaceId: string;
  slug: string;
  pin: string;
  /** Empty when it is your own personal space (the component renders `scope.personal`). */
  label: string;
  isOwnPersonal: boolean;
  shows: PickerShowGroup[];
}

function normSearch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Structured company & personal groups for the unified «Qué ves» surface:
 * companies first (with their active shows and tour lines), then personal spaces.
 */
export function pickerGroups(
  workspaces: readonly NavWorkspace[],
  projects: readonly NavProject[],
  lines: readonly NavLine[],
): PickerGroup[] {
  const companies = companySpaces(workspaces, projects);
  const companyIds = new Set(companies.map((w) => w.id));
  const showsFor = (workspaceId: string): PickerShowGroup[] =>
    projects
      .filter((x) => x.workspaceId === workspaceId && x.status !== 'archived')
      .map((p) => ({
        key: `p:${p.id}`,
        id: p.id,
        pin: projectPin(p.id),
        label: p.name,
        mark: showMark(p),
        spaceId: workspaceId,
        lines: lines
          .filter((x) => x.projectId === p.id && x.kind === TOUR)
          .map((l) => ({ key: `l:${l.id}`, id: l.id, pin: linePin(l.id), label: l.name })),
      }));

  const groups: PickerGroup[] = companies.map((w) => ({
    key: `s:${w.slug}`,
    kind: 'space',
    spaceId: w.id,
    slug: w.slug,
    pin: spacePin(w.slug),
    label: spaceName(w.name),
    isOwnPersonal: false,
    shows: showsFor(w.id),
  }));

  let own = false;
  for (const w of workspaces.filter((x) => !companyIds.has(x.id))) {
    const mine = !own && w.kind === 'personal' && (w.my_role ?? 'owner') === 'owner';
    if (mine) own = true;
    groups.push({
      key: `s:${w.slug}`,
      kind: 'personal',
      spaceId: w.id,
      slug: w.slug,
      pin: spacePin(w.slug),
      label: mine ? '' : spaceName(w.name),
      isOwnPersonal: mine,
      shows: showsFor(w.id),
    });
  }
  return groups;
}

/** Accent-insensitive filter across company names, shows, and tour lines. */
export function filterPickerGroups(
  groups: readonly PickerGroup[],
  query: string,
  personalWord: string,
): PickerGroup[] {
  const q = normSearch(query);
  if (!q) return [...groups];
  const out: PickerGroup[] = [];
  for (const g of groups) {
    const groupName = normSearch(g.label || personalWord);
    if (groupName.includes(q)) {
      out.push(g);
      continue;
    }
    const shows: PickerShowGroup[] = [];
    for (const s of g.shows) {
      if (normSearch(s.label).includes(q)) {
        shows.push(s);
        continue;
      }
      const matchedLines = s.lines.filter((l) => normSearch(l.label).includes(q));
      if (matchedLines.length > 0) shows.push({ ...s, lines: matchedLines });
    }
    if (shows.length > 0) out.push({ ...g, shows });
  }
  return out;
}

/** Whether a show/line/space/person token is currently active (directly or via its parent space). */
export function pinIsLit(
  current: readonly string[],
  token: string,
  workspaces: readonly NavWorkspace[],
  projects: readonly NavProject[],
  lines: readonly NavLine[],
): boolean {
  if (current.includes(token)) return true;
  const { kind, key } = parsePin(token);
  if (kind === 'project') {
    const p = projects.find((x) => x.id === key);
    const w = p && workspaces.find((x) => x.id === p.workspaceId);
    return Boolean(w && current.includes(spacePin(w.slug)));
  }
  if (kind === 'line') {
    const l = lines.find((x) => x.id === key);
    if (!l) return false;
    if (current.includes(projectPin(l.projectId))) return true;
    const w = workspaces.find((x) => x.id === l.workspaceId);
    return Boolean(w && current.includes(spacePin(w.slug)));
  }
  return false;
}

/**
 * Live multi-select toggle (`+` / `✓`, or Shift/Cmd+click):
 * - Direct hit removes the token.
 * - Toggling off a show that is lit via its parent space expands the space into its remaining sibling shows.
 * - Adding a space collapses any redundant child project/line pins inside that space.
 * - Adding a project collapses any redundant child line pins of that project.
 * - People (`pe:`) are orthogonal and toggle independently.
 */
export function toggleScopePin(
  current: readonly string[],
  token: string,
  workspaces: readonly NavWorkspace[],
  projects: readonly NavProject[],
  lines: readonly NavLine[],
): string[] {
  if (current.includes(token)) {
    return current.filter((p) => p !== token);
  }
  const { kind, key } = parsePin(token);
  if (kind === 'person') return [...current, token];

  if (kind === 'space') {
    const w = workspaces.find((x) => x.slug === key);
    if (!w) return [...current, token];
    const next = current.filter((p) => {
      const parsed = parsePin(p);
      if (parsed.kind === 'project') {
        const proj = projects.find((x) => x.id === parsed.key);
        return proj?.workspaceId !== w.id;
      }
      if (parsed.kind === 'line') {
        const ln = lines.find((x) => x.id === parsed.key);
        return ln?.workspaceId !== w.id;
      }
      return true;
    });
    return [...next, token];
  }

  if (kind === 'project') {
    const p = projects.find((x) => x.id === key);
    if (!p) return [...current, token];
    const w = workspaces.find((x) => x.id === p.workspaceId);
    const parentSpacePin = w ? spacePin(w.slug) : null;
    if (parentSpacePin && current.includes(parentSpacePin)) {
      const siblings = projects
        .filter((x) => x.workspaceId === p.workspaceId && x.status !== 'archived' && x.id !== p.id)
        .map((x) => projectPin(x.id));
      return [...current.filter((x) => x !== parentSpacePin), ...siblings];
    }
    const next = current.filter((x) => {
      const parsed = parsePin(x);
      if (parsed.kind === 'line') {
        const ln = lines.find((l) => l.id === parsed.key);
        return ln?.projectId !== p.id;
      }
      return true;
    });
    return [...next, token];
  }

  if (kind === 'line') {
    const l = lines.find((x) => x.id === key);
    if (!l) return [...current, token];
    const parentProjPin = projectPin(l.projectId);
    const w = workspaces.find((x) => x.id === l.workspaceId);
    const parentSpacePin = w ? spacePin(w.slug) : null;
    const next = current.filter((x) => x !== parentProjPin && x !== parentSpacePin);
    return [...next, token];
  }

  return [...current, token];
}
