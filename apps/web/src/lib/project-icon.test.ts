import { describe, expect, it } from 'vitest';
import {
  PROJECT_ICONS,
  autoProjectIcon,
  isProjectIcon,
  projectIconFor,
  resolveProjectMarkMode,
  resolveProjectMarkStyle,
} from './project-icon';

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

  it('resolves mark mode and style safely', () => {
    expect(resolveProjectMarkMode({ markMode: 'icon', markUrl: null })).toBe('icon');
    expect(resolveProjectMarkMode({ markMode: 'monogram', markUrl: null })).toBe('monogram');
    expect(resolveProjectMarkMode({ markMode: 'logo', markUrl: '/m/pr/1/mark/abc-256x256.png' })).toBe('logo');
    expect(resolveProjectMarkMode({ markMode: 'logo', markUrl: null })).toBe('icon');
    expect(resolveProjectMarkMode({ markMode: 'bogus', markUrl: null })).toBe('icon');
    expect(resolveProjectMarkStyle('silhouette')).toBe('silhouette');
    expect(resolveProjectMarkStyle('original')).toBe('original');
    expect(resolveProjectMarkStyle(null)).toBe('original');
    expect(resolveProjectMarkStyle('unknown')).toBe('original');
  });
});
