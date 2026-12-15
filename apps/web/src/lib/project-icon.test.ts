import { describe, expect, it } from 'vitest';
import { PROJECT_ICONS, autoProjectIcon, isProjectIcon, projectIconFor } from './project-icon';

describe('project-icon', () => {
  it('exposes 12 unique curated geometric icons', () => {
    expect(PROJECT_ICONS).toHaveLength(12);
    expect(new Set(PROJECT_ICONS).size).toBe(12);
  });

  it('prefers an explicit valid icon over the deterministic hash', () => {
    expect(projectIconFor('pulse', 'mamemi')).toBe('pulse');
    expect(projectIconFor('stage', 'gota')).toBe('stage');
  });

  it('falls back to a stable deterministic icon when unset or unknown', () => {
    const a = projectIconFor(null, 'mamemi');
    const b = projectIconFor(undefined, 'MaMeMi');
    const c = projectIconFor('not-an-icon', 'mamemi');
    expect(isProjectIcon(a)).toBe(true);
    expect(a).toBe(b);
    expect(a).toBe(c);
    expect(autoProjectIcon('mamemi')).toBe(a);
  });

  it('handles empty seeds cleanly', () => {
    expect(projectIconFor(null, '')).toBe(PROJECT_ICONS[0]);
    expect(projectIconFor(null, null)).toBe(PROJECT_ICONS[0]);
  });
});
