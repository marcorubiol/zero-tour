/**
 * Project geometric icons (3A + 3B).
 *
 * Twelve crisp 24×24 stroke icons for live-arts shows, drawn on the project's
 * colored identity tile. When a show has no stored `icon`, `projectIconFor`
 * assigns one deterministically from its slug/name (FNV-1a hash), so every
 * show gets a distinct, clean geometric emblem with zero setup.
 */

export const PROJECT_ICONS = [
  'peaks',
  'grid',
  'pulse',
  'stage',
  'compass',
  'sun',
  'wave',
  'spark',
  'route',
  'rings',
  'prism',
  'note',
] as const;

export type ProjectIconId = (typeof PROJECT_ICONS)[number];

const ICON_SET: ReadonlySet<string> = new Set(PROJECT_ICONS);

export function isProjectIcon(value: string | null | undefined): value is ProjectIconId {
  return typeof value === 'string' && ICON_SET.has(value);
}

/** Deterministic FNV-1a 32-bit hash so every show gets a stable default icon. */
function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Resolve the icon to draw: explicit stored value wins; otherwise hash seed. */
export function projectIconFor(icon?: string | null, seed?: string | null): ProjectIconId {
  if (isProjectIcon(icon)) return icon;
  const key = (seed ?? '').trim().toLowerCase();
  if (!key) return PROJECT_ICONS[0];
  return PROJECT_ICONS[hashSeed(key) % PROJECT_ICONS.length]!;
}

/** The auto-assigned icon for a seed (used by the icon picker's "Auto" preview). */
export function autoProjectIcon(seed?: string | null): ProjectIconId {
  return projectIconFor(null, seed);
}

/** How a show's identity tile is drawn: curated icon, 1–3 letter monogram, or uploaded logo. */
export const PROJECT_MARK_MODES = ['icon', 'monogram', 'logo'] as const;
export type ProjectMarkMode = (typeof PROJECT_MARK_MODES)[number];

/** How an uploaded custom show logo sits inside the tile: original on paper, or white silhouette over accent. */
export const PROJECT_MARK_STYLES = ['original', 'silhouette'] as const;
export type ProjectMarkStyle = (typeof PROJECT_MARK_STYLES)[number];

export function isProjectMarkMode(value: string | null | undefined): value is ProjectMarkMode {
  return value === 'icon' || value === 'monogram' || value === 'logo';
}

export function isProjectMarkStyle(value: string | null | undefined): value is ProjectMarkStyle {
  return value === 'original' || value === 'silhouette';
}

/** Resolve the effective mode to draw: falls back to 'icon' when logo mode has no uploaded image yet. */
export function resolveProjectMarkMode(opts: {
  markMode?: string | null;
  markUrl?: string | null;
}): ProjectMarkMode {
  if (opts.markMode === 'monogram') return 'monogram';
  if (opts.markMode === 'logo' && opts.markUrl) return 'logo';
  return 'icon';
}

export function resolveProjectMarkStyle(style?: string | null): ProjectMarkStyle {
  return style === 'silhouette' ? 'silhouette' : 'original';
}
