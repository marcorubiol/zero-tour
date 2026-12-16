/**
 * EL DÍA SE ABRE EN EL SITIO (ADR-249, ADR-342). El día elegido bajo su semana
 * lo dibuja la página (`dayBody`), la misma pieza que la Agenda, y no hay
 * puerta a una pantalla de Día («Día →»). Un día pedido desde fuera (`pick`,
 * una fecha tocada en Hoy) se abre él; cada elección se avisa. En escritorio
 * pasa al panel al lado del mes (ADR-349).
 */
import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MonthGrid from './MonthGrid.svelte';
import { monthSpanWeeks } from '$lib/planner';

// jsdom has no Web Animations; the day's unfold (a global slide) needs a stub.
if (!Element.prototype.animate) {
  Element.prototype.animate = function () {
    return { cancel() {}, finished: Promise.resolve(), onfinish: null } as unknown as Animation;
  };
}

const body = createRawSnippet((iso: () => string) => ({
  render: () => `<p data-testid="open-body">${iso()}</p>`,
}));

function mount(over: Record<string, unknown> = {}) {
  const onPick = vi.fn();
  const onDayOpen = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  const r = render(MonthGrid, {
    props: {
      rows: monthSpanWeeks({ year: 2026, month: 11 }, { year: 2026, month: 12 }),
      shownMonth: { year: 2026, month: 11 },
      performances: [],
      dates: [],
      locale: 'es-ES',
      onDayOpen,
      onPick,
      dayBody: body,
      ...over,
    },
    context: new Map([['$$_queryClient', client]]),
  });
  return { ...r, onPick, onDayOpen };
}

describe('MonthGrid — el día abierto en el móvil (ADR-249)', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });

  it('keeps the city, show icon and explicit option label on a phone', () => {
    const { container } = mount({ performances: [{
      id: 'p1', performed_at: '2026-11-20', status: 'hold', city: 'Barcelona',
      project: { id: 'project', slug: 'obra', name: 'Obra', workspace_id: 'w' },
    }] });
    const label = container.querySelector('.cal__stop-city')!;
    expect(label.textContent).toBe('Barcelona');
    expect(container.querySelector('.cal__stop--hold em')).not.toBeNull();
    expect(container.querySelector('.cal__stop-head .mark')).not.toBeNull();
    expect(label.closest('.cal__stop--hold')).not.toBeNull();
  });

  it('opens the day asked for, drawn by the page, with no door to a Day screen', async () => {
    const { findByTestId, queryByText, onPick } = mount({ pick: '2026-11-20' });
    expect((await findByTestId('open-body')).textContent).toBe('2026-11-20');
    expect(queryByText(/Día →/)).toBeNull();
    expect(onPick).toHaveBeenCalledWith('2026-11-20');
  });

  it('a tap on another day opens it there; a tap on the same day folds it', async () => {
    const { container, findAllByTestId, onPick, onDayOpen } = mount({ pick: '2026-11-20' });
    const num = (iso: string) => container.querySelector<HTMLElement>(`.cal__num[data-day="${iso}"] button`)!;
    await fireEvent.click(num('2026-11-12'));
    // (jsdom never ends the outro, so the old week's day may linger.)
    expect((await findAllByTestId('open-body')).map((e) => e.textContent)).toContain('2026-11-12');
    expect(onPick).toHaveBeenLastCalledWith('2026-11-12');
    await fireEvent.click(num('2026-11-12'));
    expect(onPick).toHaveBeenLastCalledWith(null);
    expect(onDayOpen).not.toHaveBeenCalled();
  });
});

describe('MonthGrid — the page folds the open day (ADR-249)', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({
      matches: true,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });

  it('a pick of null from the page folds the day', async () => {
    const { rerender, container } = mount({ pick: '2026-11-20' });
    const sel = () => [...container.querySelectorAll('.cal__day--sel')].map((e) => e.getAttribute('data-day'));
    await vi.waitFor(() => expect(sel()).toContain('2026-11-20'));
    await rerender({ pick: null });
    await vi.waitFor(() => expect(sel()).toEqual([]));
  });
});

describe('MonthGrid — el día abierto en tableta (ADR-342)', () => {
  const realMatch = window.matchMedia;
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({
      matches: false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    window.matchMedia = realMatch;
  });

  it('a date opens under its week on tablet, never a Day screen', async () => {
    const { container, findAllByTestId, onPick, onDayOpen } = mount({ pick: '2026-11-20' });
    expect((await findAllByTestId('open-body')).map((e) => e.textContent)).toContain('2026-11-20');
    const btn = container.querySelector<HTMLElement>('[data-day="2026-11-12"] button.cal__day-num')
      ?? container.querySelector<HTMLElement>('.cal__num[data-day="2026-11-12"] button')!;
    await fireEvent.click(btn);
    expect((await findAllByTestId('open-body')).map((e) => e.textContent)).toContain('2026-11-12');
    expect(onPick).toHaveBeenLastCalledWith('2026-11-12');
    expect(onDayOpen).not.toHaveBeenCalled();
  });

  it('is three days wide under the day touched, never past the grid (ADR-342 § 5)', async () => {
    const at = async (iso: string) => {
      const { container, unmount } = mount({ pick: iso });
      await vi.waitFor(() => expect(container.querySelector('[data-testid="month-pick"]')).not.toBeNull());
      const style = container.querySelector<HTMLElement>('[data-testid="month-pick"]')!.getAttribute('style') ?? '';
      unmount();
      return Number(/--pick-from: (\d)/.exec(style)?.[1]);
    };
    // Monday the 16th starts at the first column; Thursday the 19th is centred
    // under it; Saturday the 21st and Sunday the 22nd end at the grid's edge.
    expect(await at('2026-11-16')).toBe(1);
    expect(await at('2026-11-19')).toBe(3);
    expect(await at('2026-11-21')).toBe(5);
    expect(await at('2026-11-22')).toBe(5);
  });
});

describe('MonthGrid — desktop day panel (ADR-349)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the weeks together and creates on the currently selected date', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === '(min-width: 64rem)', media: q, addEventListener() {}, removeEventListener() {},
    }));
    const create = vi.fn();
    const { container, onPick, onDayOpen } = mount({ pick: '2026-11-20', onDayCreate: create });
    const button = (iso: string) => container.querySelector<HTMLButtonElement>(`.cal__num[data-day="${iso}"] button`)!;
    const panel = () => container.querySelector('aside[data-testid="month-pick"]');
    expect(panel()?.textContent).toContain('2026-11-20');
    expect(container.querySelector('.cal__grid [data-testid="month-pick"]')).toBeNull();
    const first = button('2026-11-20');
    await fireEvent.click(button('2026-12-02'));
    expect(first).toBe(button('2026-11-20'));
    expect(panel()?.textContent).toContain('2026-12-02');
    expect(onDayOpen).not.toHaveBeenCalled();
    await fireEvent.click(panel()!.querySelector('button')!);
    expect(create).toHaveBeenCalledWith('2026-12-02');
    await fireEvent.click(button('2026-12-02'));
    expect(panel()).toBeNull();
    expect(onPick).toHaveBeenLastCalledWith(null);
  });
});
