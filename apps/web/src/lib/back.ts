/**
 * «Volver» on a record's whole page (ADR-228, fase 3 de ADR-223): back goes
 * where you were, not to a fixed place. The /app layout notes every
 * navigation (`noteNavigation`, from `afterNavigate`): when there is an entry
 * of the app under this one (the lens you came from, by a link or by a
 * `goto` such as the palette's), back steps to it. With none (a pasted link,
 * a new tab, a reload) it falls to the fallback, Hoy.
 *
 * How deep: SvelteKit numbers its history entries (`history.state`, key
 * `sveltekit:history`). The number starts at a timestamp, not at 0, so it says
 * nothing alone; but the app's first entry is noted, and how far the current
 * entry is above it is how many app entries lie under it. A `goto` that
 * pushes moves it by one and one that replaces does not, so a replace never
 * counts as somewhere to go back to. Without that number (a test, a state
 * someone else wrote) only link clicks count, as before: they always push.
 */
const HISTORY_INDEX = 'sveltekit:history';

/** The number of the app's first entry, once noted. */
let base: number | null = null;
/** Link clicks minus steps back, for when there is no number to read. */
let depth = 0;

export interface NavigationNote {
  type: string;
  delta?: number;
}

function readIndex(): number | null {
  if (typeof history === 'undefined') return null;
  const index = (history.state as Record<string, unknown> | null)?.[HISTORY_INDEX];
  return typeof index === 'number' ? index : null;
}

export function noteNavigation(nav: NavigationNote, index: number | null = readIndex()): void {
  if (index !== null && (base === null || index < base)) base = index;
  if (nav.type === 'link') depth += 1;
  else if (nav.type === 'popstate' && typeof nav.delta === 'number') depth = Math.max(0, depth + nav.delta);
}

export function hasAppEntryBefore(index: number | null = readIndex()): boolean {
  if (base !== null && index !== null) return index > base;
  return depth > 0;
}

/** For tests. */
export function resetNavigationDepth(): void {
  depth = 0;
  base = null;
}

/** Click handler for a «Volver» link whose `href` is the fallback: it
    steps back through the history when there is an app entry to step to,
    and lets the link go to the fallback otherwise. */
export function backThroughHistory(event: MouseEvent): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (!hasAppEntryBefore()) return;
  event.preventDefault();
  history.back();
}
