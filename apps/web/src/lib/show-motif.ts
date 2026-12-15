/**
 * Deterministic scenic/cartographic motif selection for shows (Carril C).
 *
 * Pure and zero-dependency: hashes a show's stable key (`slug` or `id`) with
 * FNV-1a (the same hash family as `$lib/utils/accent`) into one of six quiet
 * live-arts architectural SVG archetypes plus subtle orientation and horizontal
 * offset variations. No network cost; works identically across all themes.
 */

export const SHOW_MOTIFS = [
  'proscenium',
  'route',
  'rigging',
  'amphitheatre',
  'horizon',
  'grid',
] as const;

export type ShowMotifKind = (typeof SHOW_MOTIFS)[number];

export interface ShowMotif {
  /** Architectural live-arts SVG archetype. */
  kind: ShowMotifKind;
  /** Subtle vertical reflection around the canvas midline, keeping artwork on the trailing side. */
  flip: boolean;
  /** Gentle horizontal offset in viewBox units (-28..28) so shows sharing a kind still read uniquely. */
  shiftX: number;
}

const DEFAULT_MOTIF: ShowMotif = {
  kind: 'proscenium',
  flip: false,
  shiftX: 0,
};

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Pick the deterministic motif for a show from its slug or id. */
export function showMotifFor(seed: string | null | undefined): ShowMotif {
  const key = seed?.trim().toLowerCase();
  if (!key) return DEFAULT_MOTIF;
  const h = hashSeed(key);
  const kind = SHOW_MOTIFS[h % SHOW_MOTIFS.length];
  const flip = ((h >>> 8) & 1) === 1;
  const shiftX = (((h >>> 12) % 5) - 2) * 14;
  return { kind, flip, shiftX };
}
