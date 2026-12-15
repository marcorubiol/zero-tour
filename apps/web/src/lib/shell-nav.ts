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
import type { NavProject, ResolvedScope } from '$lib/nav';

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
