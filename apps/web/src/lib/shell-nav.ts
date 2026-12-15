/**
 * THE FRAME'S SECTIONS (ADR-349 § 1, Bloque 1): what the rail lists on a
 * desktop, what the one bar at a phone's foot holds, and which of them a
 * page marks. Pure, so the rail, the bar and their tests read one answer.
 *
 * On a desktop the rail lists them all: Hoy · Planificador · Proyectos ·
 * Equipo · Conversaciones · Cuentas. On a phone the bar holds four:
 * Hoy · Planificador · Proyectos · Oficina, Oficina being the door to
 * Conversaciones, Cuentas, Equipo and Apuntes. Whoever has neither sales nor
 * money (a guest, a technician) gets three: Hoy · Planificador · Equipo.
 *
 * Access is asked, never assumed: only an explicit «no» from both questions
 * makes the guest's bar, so the bar does not change shape while they load.
 */

import type { Lens } from '$lib/stores/lens.svelte';
import type { NavLine, NavProject, ResolvedScope } from '$lib/nav';
import { projectTabHref } from '$lib/project-tabs';

export type ShellSection = 'today' | 'planner' | 'projects' | 'team' | 'conversations' | 'books' | 'office' | 'notes';

export interface SectionItem {
  id: ShellSection;
  href: string;
  /** Drawn but hidden while its access is still unknown (Cuentas): its room
      is kept so the list does not jump when the answer lands. */
  reserved?: boolean;
}

export interface NavAccess {
  /** Each toggle lens on for the screen (`lensOn`). */
  planner: boolean;
  conversations: boolean;
  books: boolean;
  /** `/api/conversations/access` → `read`; undefined while unknown. */
  convRead: boolean | undefined;
  /** `/api/money/access` → `read_money`; undefined while unknown. */
  moneyRead: boolean | undefined;
}

export const TEAM_HREF = '/app/conversations?etiqueta=team';

const HREF: Record<ShellSection, string> = {
  today: '/app/today',
  planner: '/app/planner',
  projects: '/app/projects',
  team: TEAM_HREF,
  conversations: '/app/conversations',
  books: '/app/books',
  office: '/app/office',
  notes: '/app/notes',
};

export function sectionHref(id: ShellSection): string {
  return HREF[id];
}

/** The lens a section refreshes when touched again (ADR-340 § 2); null for a page that is no lens. */
export function sectionLens(id: ShellSection): Lens | null {
  if (id === 'today') return 'desk';
  if (id === 'planner' || id === 'conversations' || id === 'books') return id;
  if (id === 'team') return 'conversations';
  return null;
}

/** The rail's sections, on a desktop. */
export function railSections(a: NavAccess): SectionItem[] {
  const out: SectionItem[] = [{ id: 'today', href: HREF.today }];
  if (a.planner) out.push({ id: 'planner', href: HREF.planner });
  out.push({ id: 'projects', href: HREF.projects });
  if (a.conversations) out.push({ id: 'team', href: HREF.team });
  if (a.conversations && a.convRead !== false) out.push({ id: 'conversations', href: HREF.conversations });
  if (a.books && a.moneyRead !== false) {
    out.push({ id: 'books', href: HREF.books, ...(a.moneyRead === true ? {} : { reserved: true }) });
  }
  return out;
}

/** A guest of the company's work: an explicit «no» to sales and to money. */
export function isGuestBar(a: Pick<NavAccess, 'convRead' | 'moneyRead'>): boolean {
  return a.moneyRead === false && a.convRead === false;
}

/** The bar at a phone's foot. */
export function phoneTabs(a: NavAccess): SectionItem[] {
  const out: SectionItem[] = [{ id: 'today', href: HREF.today }];
  if (a.planner) out.push({ id: 'planner', href: HREF.planner });
  if (isGuestBar(a)) {
    if (a.conversations) out.push({ id: 'team', href: HREF.team });
    return out;
  }
  out.push({ id: 'projects', href: HREF.projects }, { id: 'office', href: HREF.office });
  return out;
}

/** What the address shows, before any list folds it. */
export function sectionOf(pathname: string, search: URLSearchParams): ShellSection | null {
  const m = pathname.match(/^\/app\/(today|planner|projects|conversations|books|office|notes)\/?$/);
  if (!m) return null;
  const id = m[1] as ShellSection;
  if (id === 'conversations' && search.get('etiqueta') === 'team') return 'team';
  return id;
}

/** Office's rooms: on a phone, Oficina is marked on any of them. */
const OFFICE_ROOMS: ReadonlySet<ShellSection> = new Set(['office', 'conversations', 'books', 'notes', 'team']);

/**
 * The section a list marks for an address, among the ones it holds: the
 * section itself, else the door that leads to it (Oficina for its rooms on a
 * phone; Equipo for Conversaciones in a guest's bar or a rail without it).
 * Null off the sections (a record, Ajustes): nothing claims «you are here».
 */
export function activeIn(items: readonly SectionItem[], pathname: string, search: URLSearchParams): ShellSection | null {
  const here = sectionOf(pathname, search);
  if (!here) return null;
  const ids = new Set(items.map((i) => i.id));
  if (ids.has(here)) return here;
  if (ids.has('office') && OFFICE_ROOMS.has(here)) return 'office';
  if ((here === 'conversations' || here === 'team') && ids.has('team')) return 'team';
  return null;
}

/** Office's own rooms are its pages, not the one the bar shows: the Office tab, touched there, goes home to Office. */
export function isOfficeRoom(pathname: string, search: URLSearchParams): boolean {
  const here = sectionOf(pathname, search);
  return here !== null && here !== 'office' && OFFICE_ROOMS.has(here);
}

export const RAIL_PROJECTS_MAX = 8;

/**
 * The rail's active shows: the ones in scope (a pinned show or line names
 * its show; a pinned space its shows; nothing pinned, the spaces on screen),
 * never an archived one. At most `max`, and whether there are more.
 */
export function railProjects(
  projects: readonly NavProject[],
  scope: Pick<ResolvedScope, 'isEmpty' | 'workspaceIds' | 'projectIds'>,
  onScreen: ReadonlySet<string>,
  max = RAIL_PROJECTS_MAX,
): { shown: NavProject[]; more: boolean } {
  const live = projects.filter((p) => p.status !== 'archived');
  const inScope = scope.isEmpty
    ? live.filter((p) => onScreen.size === 0 || onScreen.has(p.workspaceId))
    : live.filter((p) => scope.projectIds.includes(p.id) || scope.workspaceIds.includes(p.workspaceId));
  return { shown: inScope.slice(0, max), more: inScope.length > max };
}

/**
 * THE OPEN BRANCH (ADR-349 § 3): in the rail, the show you are in opens down
 * to where you stand, Project › Line › Performance, and every other show
 * stays one closed row.
 */

/** Where an address stands in that tree; null off it. */
export type RailHere =
  | { kind: 'project'; workspaceSlug: string; projectSlug: string }
  | { kind: 'line'; workspaceSlug: string; projectSlug: string; lineSlug: string }
  | { kind: 'performance'; workspaceSlug: string; performanceSlug: string };

const PROJECT_PATH = /^\/app\/([^/]+)\/project\/([^/]+)(?:\/line\/([^/]+))?\/?$/;
const PERFORMANCE_PATH = /^\/app\/([^/]+)\/performance\/([^/]+)\/?$/;

function segment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function railHere(pathname: string): RailHere | null {
  const p = pathname.match(PROJECT_PATH);
  if (p) {
    const at = { workspaceSlug: segment(p[1]!), projectSlug: segment(p[2]!) };
    return p[3] ? { kind: 'line', ...at, lineSlug: segment(p[3]) } : { kind: 'project', ...at };
  }
  const f = pathname.match(PERFORMANCE_PATH);
  return f ? { kind: 'performance', workspaceSlug: segment(f[1]!), performanceSlug: segment(f[2]!) } : null;
}

/**
 * What the rail reads of the performance on screen: its page's answer
 * (`performancePageQuery`), already in the cache. An address alone does not
 * say whose performance it is.
 */
export interface RailPerformance {
  city?: string | null;
  venue_name?: string | null;
  venue?: { name: string } | null;
  project?: { id: string } | null;
  line?: { id: string; slug: string; name: string } | null;
}

export interface RailLeaf {
  href: string;
  /** Its city, else its venue; null when it has neither yet. */
  label: string | null;
  /** The venue, when the city is the label. */
  detail: string | null;
}

export interface RailBranchLine {
  id: string;
  name: string;
  href: string;
  /** The line's own page is on screen. */
  here: boolean;
  /** The performance on screen, when it is of this line. */
  performance: RailLeaf | null;
}

export interface RailBranch {
  projectId: string;
  /** The project's own page is on screen (else a page under it is). */
  here: boolean;
  lines: RailBranchLine[];
  /** The project's lines, when it has more open ones than the branch lists. */
  moreHref: string | null;
  /** The performance on screen, when it is of no line. */
  performance: RailLeaf | null;
}

export const RAIL_LINES_MAX = 6;

const clean = (s: string | null | undefined) => s?.trim() || null;

/**
 * The branch of the show on screen, among the shows the rail lists; null
 * when the address is off the tree, or names a show the rail does not list.
 * Its lines are the open ones (`openLineIds`; null while unknown, and then
 * all of them), at most `max`; the line you are in is always among them,
 * closed or past the cut.
 */
export function railBranch(
  here: RailHere | null,
  shown: readonly NavProject[],
  lines: readonly NavLine[],
  opts: { openLineIds?: ReadonlySet<string> | null; performance?: RailPerformance | null; max?: number } = {},
): RailBranch | null {
  if (!here) return null;
  const { openLineIds = null, performance = null, max = RAIL_LINES_MAX } = opts;
  const inSpace = shown.filter((p) => p.workspaceSlug === here.workspaceSlug);
  const project =
    here.kind === 'performance'
      ? inSpace.find((p) => p.id === performance?.project?.id)
      : inSpace.find((p) => p.slug === here.projectSlug);
  if (!project) return null;

  const home = `/app/${project.workspaceSlug}/project/${project.slug}`;
  type Row = Pick<NavLine, 'id' | 'slug' | 'name'>;
  const own: Row[] = lines.filter((l) => l.projectId === project.id);
  const open = openLineIds ? own.filter((l) => openLineIds.has(l.id)) : own;

  // The page's answer names its line even when the lines' list has not come.
  const ofPage = here.kind === 'performance' ? (performance?.line ?? null) : null;
  const current: Row | null =
    here.kind === 'line'
      ? (own.find((l) => l.slug === here.lineSlug) ?? null)
      : ofPage && (own.find((l) => l.id === ofPage.id) ?? ofPage);

  const listed = open.slice(0, Math.max(0, max));
  if (current && !listed.some((l) => l.id === current.id)) {
    if (listed.length > 0 && listed.length >= max) listed[listed.length - 1] = current;
    else listed.push(current);
  }

  let leaf: RailLeaf | null = null;
  if (here.kind === 'performance') {
    const city = clean(performance?.city);
    const venue = clean(performance?.venue_name) ?? clean(performance?.venue?.name);
    leaf = {
      href: `/app/${here.workspaceSlug}/performance/${here.performanceSlug}`,
      label: city ?? venue,
      detail: city && venue && venue !== city ? venue : null,
    };
  }

  return {
    projectId: project.id,
    here: here.kind === 'project',
    lines: listed.map((l) => {
      const isCurrent = current?.id === l.id;
      return {
        id: l.id,
        name: l.name,
        href: `${home}/line/${l.slug}`,
        here: isCurrent && here.kind === 'line',
        performance: isCurrent ? leaf : null,
      };
    }),
    moreHref: open.some((l) => !listed.some((x) => x.id === l.id))
      ? projectTabHref({ pathname: home, search: '' }, 'lineas')
      : null,
    performance: current ? null : leaf,
  };
}
