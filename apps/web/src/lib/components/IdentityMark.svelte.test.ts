/**
 * The company's stage (ADR-324, after ADR-306): the company's letters alone,
 * a word on the stage, two shows standing on it, a line's kind cell, and the
 * mark kept from the screen reader inside a control that already names it.
 */
import { render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import IdentityMark from './IdentityMark.svelte';

const cells = (c: HTMLElement) =>
  [...c.querySelectorAll('.mark__space, .mark__chip')].map((el) =>
    el.classList.contains('mark__chip') ? el.getAttribute('data-icon') : el.textContent,
  );

describe('IdentityMark, the address', () => {
  it('the space alone: its cell in lowercase and no project cell', () => {
    const { container } = render(IdentityMark, { space: { name: 'MüK Cia' } });
    expect(cells(container)).toEqual(['mc']);
  });
  it('the space alone in `full`: the word stands on the stage («mc Todo»)', () => {
    const { container } = render(IdentityMark, { space: { name: 'MüK Cia' }, variant: 'full', name: 'Todo' });
    expect(cells(container)).toEqual(['mc']);
    expect(container.querySelector('.mark__stage .mark__name')?.textContent).toBe('Todo');
  });
  it('a show on the stage: both inside it, the name beside the pack', () => {
    const { container } = render(IdentityMark, {
      space: { name: 'MüK Cia' },
      accent: 'var(--accent-3)',
      icon: 'stage',
      initials: 'VR',
      name: 'Vol Ras',
      variant: 'full',
    });
    const stage = container.querySelector('.mark__stage')!;
    expect(cells(stage as HTMLElement)).toEqual(['mc', 'stage']);
    expect(stage.querySelector('.mark__chip svg')).not.toBeNull();
    expect(stage.querySelector('.mark__name')).toBeNull();
    expect(container.querySelector('.mark__name')?.textContent).toBe('Vol Ras');
  });
  it('two shows: the company, then both cells, each with its own hue and icon', () => {
    const { container } = render(IdentityMark, {
      space: { name: 'MüK Cia' },
      accent: 'var(--accent-3)',
      icon: 'peaks',
      initials: 'MdF',
      name: 'Mar de fons',
      also: [{ accent: 'var(--accent-7)', icon: 'pulse', initials: 'VR', name: 'Vol Ras' }],
    });
    expect(cells(container)).toEqual(['mc', 'peaks', 'pulse']);
    const chips = container.querySelectorAll<HTMLElement>('.mark__chip');
    expect(chips[1].style.getPropertyValue('--c')).toBe('var(--accent-7)');
  });
  it('a line: the kind cell hung off the show, only with one show', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', initials: 'VR', name: 'Vol Ras', kind: 'tour' });
    const kindEl = container.querySelector('.mark__kind');
    expect(kindEl?.getAttribute('data-kind')).toBe('tour');
    expect(kindEl?.querySelector('svg')).not.toBeNull();
    const two = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Vol Ras', kind: 'tour', also: [{ accent: 'var(--accent-7)', name: 'MaMeMi' }] });
    expect(two.container.querySelector('.mark__kind')).toBeNull();
  });
  it('decorative: hidden from assistive tech', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Mar de fons', decorative: true });
    expect(container.querySelector('.mark')!.getAttribute('aria-hidden')).toBe('true');
  });
  it('without decorative the cells keep their names', () => {
    const { container } = render(IdentityMark, { accent: 'var(--accent-3)', name: 'Mar de fons' });
    expect(container.querySelector('.mark')!.hasAttribute('aria-hidden')).toBe(false);
    expect(container.querySelector('.mark__chip')!.getAttribute('aria-label')).toBe('Mar de fons');
  });
  it('monogram mode draws stored or derived letters instead of an icon', () => {
    const { container } = render(IdentityMark, {
      accent: 'var(--accent-5)',
      name: 'MaMeMi',
      initials: 'MM',
      markMode: 'monogram',
    });
    const chip = container.querySelector('.mark__chip')!;
    expect(chip.getAttribute('data-mark-mode')).toBe('monogram');
    expect(chip.classList.contains('mark__chip--wide')).toBe(false);
    expect(chip.querySelector('svg')).toBeNull();
    expect(chip.querySelector('.mark__mono')?.textContent).toBe('MM');

    const three = render(IdentityMark, {
      accent: 'var(--accent-5)',
      name: 'MaMeMi',
      initials: 'MaM',
      markMode: 'monogram',
    });
    const wideChip = three.container.querySelector('.mark__chip')!;
    expect(wideChip.classList.contains('mark__chip--wide')).toBe(true);
    expect(wideChip.querySelector('.mark__mono--3')?.textContent).toBe('MaM');
  });
  it('logo mode renders original image tile or silhouette mask and falls back to icon without url', () => {
    const url = '/m/pr/00000000-0000-0000-0000-000000000001/mark/0123456789abcdef0123456789abcdef-256x256.png';
    const orig = render(IdentityMark, {
      accent: 'var(--accent-5)',
      name: 'MaMeMi',
      markMode: 'logo',
      markUrl: url,
      markStyle: 'original',
    });
    const origChip = orig.container.querySelector('.mark__chip')!;
    expect(origChip.classList.contains('mark__chip--logo-paper')).toBe(true);
    expect(origChip.querySelector<HTMLImageElement>('img.mark__logo-img')?.getAttribute('src')).toBe(url);

    const sil = render(IdentityMark, {
      accent: 'var(--accent-5)',
      name: 'MaMeMi',
      markMode: 'logo',
      markUrl: url,
      markStyle: 'silhouette',
    });
    const silChip = sil.container.querySelector('.mark__chip')!;
    expect(silChip.classList.contains('mark__chip--logo-paper')).toBe(false);
    expect(silChip.querySelector('.mark__logo-mask')).not.toBeNull();

    const empty = render(IdentityMark, {
      accent: 'var(--accent-5)',
      name: 'MaMeMi',
      icon: 'stage',
      markMode: 'logo',
      markUrl: null,
    });
    const emptyChip = empty.container.querySelector('.mark__chip')!;
    expect(emptyChip.getAttribute('data-mark-mode')).toBe('icon');
    expect(emptyChip.querySelector('svg')).not.toBeNull();
  });
});
