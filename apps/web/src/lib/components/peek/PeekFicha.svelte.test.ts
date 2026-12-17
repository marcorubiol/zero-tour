import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { peekSheet } from '$lib/peek.svelte';
import PeekFichaHarness from '../test/PeekFichaHarness.svelte';

afterEach(() => cleanup());

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
  proto.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  proto.close = function (this: HTMLDialogElement) {
    if (!this.hasAttribute('open')) return;
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') {
    (globalThis as unknown as { CSS: { supports: () => boolean } }).CSS = { supports: () => false };
  }
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = () => ({ matches: false, media: '', onchange: null, addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => false }) as MediaQueryList;
  }
});

describe('Peek + Ficha · focus-only sheet without paper', () => {
  it('omits .ficha__paper and marks the sheet focus-only when dossier is absent', async () => {
    const { container, rerender } = render(PeekFichaHarness, { withPaper: false });
    await tick();

    const sheet = container.querySelector('[data-testid="peek-sheet"]')!;
    const ficha = container.querySelector('[data-testid="ficha"]')!;
    expect(sheet.classList.contains('peek__sheet--sticky')).toBe(true);
    expect(sheet.classList.contains('peek__sheet--focus-only')).toBe(true);
    expect(ficha.classList.contains('ficha--focus-only')).toBe(true);
    expect(container.querySelector('.ficha__paper')).toBeNull();
    expect(container.querySelector('[data-testid="peek-foot"]')).not.toBeNull();

    await rerender({ withPaper: true });
    await tick();
    expect(sheet.classList.contains('peek__sheet--focus-only')).toBe(false);
    expect(ficha.classList.contains('ficha--focus-only')).toBe(false);
    expect(container.querySelector('.ficha__paper')).not.toBeNull();
  });

  it('closes on swipe-down from the sticky Ficha header even when scrolled, and ignores horizontal swipes', async () => {
    // Reduced motion so endDrag invokes onclose synchronously without waiting 600ms.
    window.matchMedia = vi.fn(() => ({
      matches: true,
      media: '(prefers-reduced-motion: reduce)',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const onclose = vi.fn();
    const { container } = render(PeekFichaHarness, { withPaper: true, onclose });
    await tick();
    await new Promise((r) => setTimeout(r, 0));

    const sheet = container.querySelector<HTMLElement>('[data-testid="peek-sheet"]')!;
    const body = container.querySelector<HTMLElement>('.peek__body')!;
    const pin = container.querySelector<HTMLElement>('.ficha__pin')!;
    Object.defineProperty(sheet, 'offsetHeight', { configurable: true, value: 600 });

    // Horizontal swipe on body must not close the sheet.
    fireEvent(body, new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [{ clientX: 40, clientY: 300 }] as never }));
    fireEvent(body, new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [{ clientX: 200, clientY: 330 }] as never }));
    fireEvent(body, new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [] as never }));
    await tick();
    expect(onclose).not.toHaveBeenCalled();

    // Swiping down on body while scrolled down must not close the sheet.
    body.scrollTop = 140;
    fireEvent(body, new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [{ clientX: 180, clientY: 260 }] as never }));
    fireEvent(body, new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [{ clientX: 180, clientY: 500 }] as never }));
    fireEvent(body, new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [] as never }));
    await tick();
    expect(onclose).not.toHaveBeenCalled();

    // Swiping down on the sticky tinted Ficha header (.ficha__pin) closes even while scrolled.
    fireEvent(pin, new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [{ clientX: 180, clientY: 100 }] as never }));
    fireEvent(pin, new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [{ clientX: 180, clientY: 360 }] as never }));
    fireEvent(pin, new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [] as never }));
    await tick();
    expect(onclose).toHaveBeenCalledTimes(1);
  });

  it('never replays the desktop appear fade after a View Transition morph finishes', async () => {
    peekSheet.morphing = true;
    try {
      const { container } = render(PeekFichaHarness, { withPaper: true });
      await tick();
      const sheet = container.querySelector<HTMLElement>('[data-testid="peek-sheet"]')!;
      expect(sheet.classList.contains('peek__sheet--appear')).toBe(false);

      // Finishing the View Transition must NOT add .peek__sheet--appear (which would blink opacity 0 -> 1).
      peekSheet.morphing = false;
      await tick();
      expect(sheet.classList.contains('peek__sheet--appear')).toBe(false);
    } finally {
      peekSheet.morphing = false;
    }

    cleanup();
    const { container } = render(PeekFichaHarness, { withPaper: true });
    await tick();
    const sheet = container.querySelector<HTMLElement>('[data-testid="peek-sheet"]')!;
    expect(sheet.classList.contains('peek__sheet--appear')).toBe(true);
  });
});
