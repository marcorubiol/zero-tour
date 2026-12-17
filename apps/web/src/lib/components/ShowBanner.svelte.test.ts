import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ShowBanner from './ShowBanner.svelte';
import { tick } from 'svelte';
import { saveCoverChoice } from '$lib/show-cover';
import { showMotifFor } from '$lib/show-motif';

describe('ShowBanner', () => {
  it('renders the deterministic scenic motif and sets --c from accent in hero mode', () => {
    const { container } = render(ShowBanner, {
      accent: 'var(--accent-4)',
      seed: 'vol-ras',
      variant: 'hero',
    });
    const banner = container.querySelector<HTMLElement>('.show-banner')!;
    expect(banner.classList.contains('show-banner--hero')).toBe(true);
    expect(banner.classList.contains('show-banner--neutral')).toBe(false);
    expect(banner.dataset.motif).toBe(showMotifFor('vol-ras').kind);
    expect(banner.style.getPropertyValue('--c')).toBe('var(--accent-4)');
    expect(banner.hasAttribute('aria-hidden')).toBe(false);
    expect(container.querySelector('.show-banner__svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('previews without overwriting the saved illustration and keeps repeated slugs separate', async ({ onTestFinished }) => {
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    const seed = 'same';
    const a = render(ShowBanner, { seed, projectId: 'company-a' });
    const b = render(ShowBanner, { seed, projectId: 'company-b' });
    const preview = render(ShowBanner, { seed, projectId: 'company-a', preview: 'grid' });
    const motif = (view: typeof a) => view.container.querySelector('.show-banner')?.getAttribute('data-motif');
    const custom = showMotifFor(seed).kind === 'route' ? 'rigging' : 'route';
    expect(saveCoverChoice('company-a', custom)).toBe(true);
    await tick();
    expect(motif(a)).toBe(custom);
    expect(motif(b)).toBe(showMotifFor(seed).kind);
    expect(motif(preview)).toBe('grid');
    expect(saveCoverChoice('company-a', null)).toBe(true);
    await tick();
    expect(motif(a)).toBe(showMotifFor(seed).kind);
  });

  it('hides the decorative strip from assistive tech', () => {
    const { container } = render(ShowBanner, {
      accent: 'var(--accent-2)',
      seed: 'mamemi',
      variant: 'strip',
    });
    const banner = container.querySelector<HTMLElement>('.show-banner')!;
    expect(banner.classList.contains('show-banner--strip')).toBe(true);
    expect(banner.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.show-banner__body')).toBeNull();
  });

  it('falls back to neutral paper when accent is absent', () => {
    const { container } = render(ShowBanner, { accent: null, seed: 'pending' });
    const banner = container.querySelector<HTMLElement>('.show-banner')!;
    expect(banner.classList.contains('show-banner--neutral')).toBe(true);
    expect(banner.style.getPropertyValue('--c')).toBe('');
  });
});
