import { describe, expect, test } from 'vitest';
import { SHOW_MOTIFS, showMotifFor } from './show-motif';

describe('showMotifFor', () => {
  test('returns a stable fallback for missing or empty seeds', () => {
    const empty = showMotifFor('');
    expect(empty).toEqual({ kind: 'proscenium', flip: false, shiftX: 0 });
    expect(showMotifFor(null)).toEqual(empty);
    expect(showMotifFor(undefined)).toEqual(empty);
    expect(showMotifFor('   ')).toEqual(empty);
  });

  test('is deterministic and case/whitespace-insensitive for a given slug', () => {
    const a = showMotifFor('vol-ras');
    const b = showMotifFor('vol-ras');
    const c = showMotifFor('  Vol-Ras  ');
    expect(a).toEqual(b);
    expect(a).toEqual(c);
    expect(SHOW_MOTIFS).toContain(a.kind);
    expect(typeof a.flip).toBe('boolean');
    expect(a.shiftX).toBeGreaterThanOrEqual(-28);
    expect(a.shiftX).toBeLessThanOrEqual(28);
    expect(a.shiftX % 14).toBe(0);
  });

  test('distributes distinct show slugs across multiple motif archetypes', () => {
    const slugs = [
      'vol-ras',
      'mamemi',
      'mar-de-fons',
      'la-tempesta',
      'el-viatge',
      'nits-de-circ',
      'sonata-blanca',
      'cendra',
      'horitzo',
      'solstici',
      'tramuntana',
      'miratge',
    ];
    const kinds = new Set(slugs.map((s) => showMotifFor(s).kind));
    expect(kinds.size).toBeGreaterThanOrEqual(4);
  });
});
