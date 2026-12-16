/**
 * The tabs of a performance's ficha (ADR-349, block 4): Hoja de ruta · Viaje ·
 * Equipo · Gestión. The running order lives in Hoja de ruta.
 *
 * On the page, which one is open is a fact of the URL:
 *
 *   `?tab=equipo`  the tab, written by the tab bar (no param is Hoja de ruta);
 *   `#who-goes`    a link to a block from before the tabs (`#who-goes`,
 *                  `#details`, `#papers`…): its block lives in a tab now, so
 *                  its hash opens that tab. The hash wins over the param: it
 *                  names a place, the param a view.
 *
 * In the vistazo the URL belongs to the lens under it (the project's page
 * already uses `?tab=`), so the vistazo keeps the tab as its own state and
 * reads nothing of the URL. Without network or DOM: the record asks here.
 */

export const PERF_TABS = ['hoja', 'viaje', 'equipo', 'gestion'] as const;
export type PerfTab = (typeof PERF_TABS)[number];

export const DEFAULT_PERF_TAB: PerfTab = 'hoja';
export const PERF_TAB_PARAM = 'tab';

/** The dictionary key of each tab's word (a voice may say it otherwise). */
export const PERF_TAB_WORD: Record<PerfTab, string> = {
  hoja: 'perf_tabs.hoja',
  viaje: 'perf_tabs.viaje',
  equipo: 'perf_tabs.equipo',
  gestion: 'perf_tabs.gestion',
};

/** Legacy `?tab=` params from the 6-tab version fold cleanly into the 4 icon sections. */
const LEGACY_TAB_ALIAS: Readonly<Record<string, PerfTab>> = {
  comidas: 'viaje',
  materiales: 'gestion',
};

/** The id of each tab's panel. */
export function perfPanelId(tab: PerfTab): string {
  return `perf-panel-${tab}`;
}

/** The id of a tab's button, which names its panel (`aria-labelledby`). */
export function perfTabId(tab: PerfTab): string {
  return `perf-tab-${tab}`;
}

/**
 * The anchors of the blocks that lived in the long column, by the tab that
 * holds them now. A link written before the tabs still lands on its block.
 */
const ANCHOR_TAB = {
  'running-order': 'hoja',
  venue: 'hoja',
  trips: 'viaje',
  stay: 'viaje',
  eat: 'viaje',
  'who-goes': 'equipo',
  team: 'equipo',
  clash: 'equipo',
  papers: 'gestion',
  notes: 'gestion',
  details: 'gestion',
  money: 'gestion',
  roadsheet: 'gestion',
} as const satisfies Record<string, PerfTab>;

export function isPerfTab(value: string | null | undefined): value is PerfTab {
  return (PERF_TABS as readonly string[]).includes(value ?? '');
}

/** The tab a hash names (`#who-goes` is Equipo, `#perf-panel-viaje` is Viaje), or null. */
export function perfTabOfHash(hash: string): PerfTab | null {
  const id = hash.replace(/^#/, '');
  if (!id) return null;
  const panel = PERF_TABS.find((tab) => perfPanelId(tab) === id);
  return panel ?? (Object.hasOwn(ANCHOR_TAB, id) ? ANCHOR_TAB[id as keyof typeof ANCHOR_TAB] : null);
}

/** The open tab of a URL: its hash's, else its `?tab=` (including legacy aliases), else Hoja de ruta. */
export function perfTabOf(url: Pick<URL, 'searchParams' | 'hash'>): PerfTab {
  const param = url.searchParams.get(PERF_TAB_PARAM);
  const resolved = isPerfTab(param) ? param : (param ? LEGACY_TAB_ALIAS[param] : undefined);
  return perfTabOfHash(url.hash) ?? resolved ?? DEFAULT_PERF_TAB;
}

/**
 * The address of a tab from the page it is on: the same path and params
 * (`?share=1` stays), the tab in `?tab=` (Hoja de ruta is the bare address)
 * and no hash, so a hash that opened another tab does not hold the page there.
 */
export function perfTabHref(url: Pick<URL, 'pathname' | 'search'>, tab: PerfTab): string {
  const params = new URLSearchParams(url.search);
  if (tab === DEFAULT_PERF_TAB) params.delete(PERF_TAB_PARAM);
  else params.set(PERF_TAB_PARAM, tab);
  const search = params.toString();
  return `${url.pathname}${search ? `?${search}` : ''}`;
}

/**
 * The tab a key moves to in the tab bar (the tablist pattern: the arrows step
 * and wrap, Home and End go to the ends), or null when the key is not one of
 * the bar's.
 */
export function perfTabByKey(current: PerfTab, key: string): PerfTab | null {
  const i = PERF_TABS.indexOf(current);
  const last = PERF_TABS.length - 1;
  if (key === 'ArrowRight') return PERF_TABS[i === last ? 0 : i + 1]!;
  if (key === 'ArrowLeft') return PERF_TABS[i === 0 ? last : i - 1]!;
  if (key === 'Home') return PERF_TABS[0];
  if (key === 'End') return PERF_TABS[last]!;
  return null;
}

// «Hoja» means the day's timeline. The legacy #roadsheet link still names
// the shared note in Gestión. Two doors in one tab never share a destination.
export type PerfDoor = 'roadsheet' | 'venue' | 'papers' | 'money';

export function perfDoorTarget(door: PerfDoor) {
  const anchor = door === 'roadsheet' ? 'running-order' : door;
  return { tab: ANCHOR_TAB[anchor], anchor, door };
}
