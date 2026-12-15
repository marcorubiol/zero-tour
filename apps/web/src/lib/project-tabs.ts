/**
 * The tabs of a show's page (ADR-349, block 3): Resumen · Bolos · Líneas ·
 * Equipo · Rider y ficha · Público. Which one is open is a fact of the URL
 * and of nothing else:
 *
 *   `?tab=bolos`   the tab, written by the tab bar (no param is Resumen);
 *   `#team`        a link to a block, from before the tabs or from another
 *                  page (`#bolos`, `#team`, `#rider`, `#publico`): the block
 *                  lives in a tab now, so its hash opens that tab. The hash
 *                  wins over the param: it names a place, the param a view.
 *
 * Each panel keeps the id its block had, so every old link still lands.
 * Without network or DOM: the page reads the URL and asks here.
 */

import { TEAM_ANCHOR } from './first-day';

export const PROJECT_TABS = ['resumen', 'bolos', 'lineas', 'equipo', 'rider', 'publico'] as const;
export type ProjectTab = (typeof PROJECT_TABS)[number];

export const DEFAULT_PROJECT_TAB: ProjectTab = 'resumen';
export const PROJECT_TAB_PARAM = 'tab';

/** The id of each tab's panel: the anchor of its block. */
export const PROJECT_PANEL_ID: Record<ProjectTab, string> = {
  resumen: 'resumen',
  bolos: 'bolos',
  lineas: 'lineas',
  equipo: TEAM_ANCHOR,
  rider: 'rider',
  publico: 'publico',
};

/** The id of a tab's button, which names its panel (`aria-labelledby`). */
export function projectTabId(tab: ProjectTab): string {
  return `project-tab-${tab}`;
}

function isProjectTab(value: string | null): value is ProjectTab {
  return (PROJECT_TABS as readonly string[]).includes(value ?? '');
}

/** The tab a hash names (`#team` is Equipo), or null when it names none. */
export function projectTabOfHash(hash: string): ProjectTab | null {
  const id = hash.replace(/^#/, '');
  if (!id) return null;
  return PROJECT_TABS.find((tab) => PROJECT_PANEL_ID[tab] === id) ?? null;
}

/** The open tab of a URL: its hash's, else its `?tab=`, else Resumen. */
export function projectTabOf(url: Pick<URL, 'searchParams' | 'hash'>): ProjectTab {
  const param = url.searchParams.get(PROJECT_TAB_PARAM);
  return projectTabOfHash(url.hash) ?? (isProjectTab(param) ? param : DEFAULT_PROJECT_TAB);
}

/**
 * The address of a tab from the page it is on: the same path and params, the
 * tab in `?tab=` (Resumen is the bare address) and no hash, so a hash that
 * opened another tab does not hold the page there. With `anchor`, the address
 * goes down to the panel too (a link from elsewhere in the page).
 */
export function projectTabHref(
  url: Pick<URL, 'pathname' | 'search'>,
  tab: ProjectTab,
  opts: { anchor?: boolean } = {},
): string {
  const params = new URLSearchParams(url.search);
  if (tab === DEFAULT_PROJECT_TAB) params.delete(PROJECT_TAB_PARAM);
  else params.set(PROJECT_TAB_PARAM, tab);
  const search = params.toString();
  return `${url.pathname}${search ? `?${search}` : ''}${opts.anchor ? `#${PROJECT_PANEL_ID[tab]}` : ''}`;
}

/**
 * The tab a key moves to in the tab bar (the tablist pattern: the arrows step
 * and wrap, Home and End go to the ends), or null when the key is not one of
 * the bar's.
 */
export function projectTabByKey(current: ProjectTab, key: string): ProjectTab | null {
  const i = PROJECT_TABS.indexOf(current);
  const last = PROJECT_TABS.length - 1;
  if (key === 'ArrowRight') return PROJECT_TABS[i === last ? 0 : i + 1]!;
  if (key === 'ArrowLeft') return PROJECT_TABS[i === 0 ? last : i - 1]!;
  if (key === 'Home') return PROJECT_TABS[0];
  if (key === 'End') return PROJECT_TABS[last]!;
  return null;
}
