import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import ShowBanner from './ShowBanner.svelte';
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
