/**
 * Cuentas' two blocks of ADR-349, bloque 6, drawn:
 * - the company bar says ONE company at a time, with its tax id (or that it
 *   is missing), and a press changes it;
 * - «Por proyecto» says income, costs and margin per show, a percentage only
 *   where there is income, and a row is a door to the book.
 */
import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CompanyBar, { type BarCompany } from './CompanyBar.svelte';
import ProjectMargins, { type MarginRow } from './ProjectMargins.svelte';
import { autoProjectIcon } from '$lib/project-icon';
import { marginFigures, projectMargins } from '$lib/books-front';

const MUK: BarCompany = { id: 'w-muk', slug: 'muk', name: 'MüK Cia', tax: { kind: 'set', taxId: 'B12345678', legalName: 'MüK Cia SL' } };
const BAND: BarCompany = { id: 'w-band', slug: 'band', name: 'La Banda', tax: { kind: 'missing', canEdit: true } };

afterEach(cleanup);

describe('the company bar', () => {
  it('several companies: one pressed, never two; a press asks for the other', async () => {
    const onpick = vi.fn();
    const { getByTestId, container } = render(CompanyBar, { companies: [MUK, BAND], activeId: MUK.id, onpick, onfill: vi.fn() });
    const bar = getByTestId('books-company-bar');
    expect(bar.dataset.company).toBe('muk');
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('button[data-company]')];
    expect(buttons.map((b) => [b.dataset.company, b.getAttribute('aria-pressed')])).toEqual([['muk', 'true'], ['band', 'false']]);
    // Each company says its own tax id, beside its own name.
    expect(buttons[0]!.querySelector('[data-tax="set"]')?.textContent).toContain('B12345678');
    expect(buttons[1]!.querySelector('[data-tax="missing"]')).not.toBeNull();
    expect(buttons[1]!.textContent).not.toContain('B12345678');
    await fireEvent.click(buttons[1]!);
    expect(onpick).toHaveBeenCalledWith(BAND);
  });

  it('while the company is not known, none is pressed', () => {
    const { container, getByTestId } = render(CompanyBar, { companies: [MUK, BAND], activeId: null, onpick: vi.fn(), onfill: vi.fn() });
    expect(container.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    expect(getByTestId('books-company-bar').getAttribute('aria-busy')).toBe('true');
  });

  it('one company: no selector, its name and tax id still said', () => {
    const { getByTestId, container } = render(CompanyBar, { companies: [MUK], activeId: MUK.id, onpick: vi.fn(), onfill: vi.fn() });
    expect(container.querySelectorAll('button[data-company]')).toHaveLength(0);
    const bar = getByTestId('books-company-bar');
    expect(bar.textContent).toContain('mük cia');
    expect(bar.textContent).toContain('B12345678');
  });

  it('one company without a tax id: said, with the way to fill it in for who may', async () => {
    const onfill = vi.fn();
    const first = render(CompanyBar, { companies: [BAND], activeId: BAND.id, onpick: vi.fn(), onfill });
    expect(first.container.querySelector('[data-tax="missing"]')).not.toBeNull();
    await fireEvent.click(first.getByTestId('books-company-fill'));
    expect(onfill).toHaveBeenCalledWith(BAND);
    first.unmount();
    const reader: BarCompany = { ...BAND, tax: { kind: 'missing', canEdit: false } };
    const second = render(CompanyBar, { companies: [reader], activeId: reader.id, onpick: vi.fn(), onfill });
    expect(second.queryByTestId('books-company-fill')).toBeNull();
    expect(second.container.querySelector('[data-tax="missing"]')).not.toBeNull();
  });

  it('nothing is said of a tax id not read yet, and no bar without companies', () => {
    const unread: BarCompany = { ...MUK, tax: { kind: 'unknown' } };
    const one = render(CompanyBar, { companies: [unread], activeId: unread.id, onpick: vi.fn(), onfill: vi.fn() });
    expect(one.container.querySelector('[data-tax]')).toBeNull();
    one.unmount();
    const none = render(CompanyBar, { companies: [], activeId: null, onpick: vi.fn(), onfill: vi.fn() });
    expect(none.queryByTestId('books-company-bar')).toBeNull();
  });
});

describe('«Por proyecto»', () => {
  const fig = (currency: string, collected: number, pending: number, spent: number) => ({ currency, collected, pending, spent, other: 0, left: collected + pending - spent });
  const scope = (id: string, name: string, ...figures: ReturnType<typeof fig>[]) => ({ kind: 'project' as const, id, projectId: id, name, figures });
  const rows: MarginRow[] = projectMargins(
    [scope('vr', 'Vol Ras', fig('EUR', 8000, 2000, 2500), fig('GBP', 900, 0, 300)), scope('nit', 'Nit', fig('EUR', 0, 0, 820))],
    new Map([['vr', 5]]),
  ).map((p) => ({
    ...p,
    accent: 'var(--accent-1)',
    initials: null,
    icon: p.projectId === 'vr' ? 'stage' : null,
    slug: p.projectId === 'vr' ? 'vol-ras' : 'nit-fosca',
    href: `/app/muk/project/${p.projectId}/`,
    lines: p.projectId === 'vr' ? [{ id: 'gira', name: 'Gira 26', href: '/app/muk/project/vr/line/gira', figures: [marginFigures(fig('EUR', 3000, 0, 500))] }] : [],
  }));

  it('uses the saved icon or the stable project slug, even when the name differs', () => {
    const { getAllByTestId } = render(ProjectMargins, { rows, selectedId: null, onpick: vi.fn(), note: '' });
    const icons = getAllByTestId('books-project-row').map((row) => row.querySelector('[data-icon]')?.getAttribute('data-icon'));
    expect(icons).toEqual(['stage', autoProjectIcon('nit-fosca')]);
  });

  it('a row per show and currency: income, costs, margin and its percentage', () => {
    const { getAllByTestId, getByTestId } = render(ProjectMargins, { rows, selectedId: null, onpick: vi.fn(), note: 'season 26-27' });
    expect(getByTestId('books-tax-projects').textContent?.trim().length).toBeGreaterThan(0);
    const [vr, nit] = getAllByTestId('books-project-row');
    expect(vr!.querySelectorAll('.pm__row:not(.pm__row--line)')).toHaveLength(2);
    const eur = vr!.querySelector('.pm__row[data-currency="EUR"]')!;
    expect(eur.querySelector('[data-fig="income"]')?.textContent).toMatch(/10[.,\s]?000/);
    expect(eur.querySelector('[data-fig="margin"]')?.textContent).toMatch(/7[.,\s]?500/);
    expect(eur.querySelector('[data-testid="books-margin-pct"]')?.textContent).toContain('75');
    // Pounds on their own row, never added to the euros.
    expect(vr!.querySelector('.pm__row[data-currency="GBP"] [data-fig="income"]')?.textContent).toMatch(/900/);
    // Its tour hangs under it.
    expect(vr!.querySelector('.pm__row--line a')?.getAttribute('href')).toBe('/app/muk/project/vr/line/gira');
    // No income: no percentage, and no «NaN» anywhere.
    expect(nit!.querySelector('[data-testid="books-margin-pct"]')).toBeNull();
    expect(nit!.textContent).not.toContain('NaN');
    expect(vr!.textContent).not.toContain('NaN');
  });

  it('the bar is as long as the show against the largest, and holds what is left', () => {
    const { getAllByTestId } = render(ProjectMargins, { rows, selectedId: null, onpick: vi.fn(), note: '' });
    const [vr, nit] = getAllByTestId('books-project-row');
    const bar = (el: Element) => el.querySelector<HTMLElement>('.pm__bar')!;
    expect(bar(vr!).style.getPropertyValue('--share')).toBe('1');
    expect(bar(vr!).style.getPropertyValue('--kept')).toBe('0.75');
    expect(Number(bar(nit!).style.getPropertyValue('--share'))).toBeCloseTo(0.082, 3);
    expect(bar(nit!).style.getPropertyValue('--kept')).toBe('0');
  });

  it('a row is a door to the book: its button, or a press anywhere on it; its links keep theirs', async () => {
    const onpick = vi.fn();
    const { getAllByTestId } = render(ProjectMargins, { rows, selectedId: 'nit', onpick, note: '' });
    const [vr, nit] = getAllByTestId('books-project-row');
    expect(vr!.querySelector('.pm__pick')?.getAttribute('aria-pressed')).toBe('false');
    expect(nit!.querySelector('.pm__pick')?.getAttribute('aria-pressed')).toBe('true');
    await fireEvent.click(vr!.querySelector('.pm__pick')!);
    expect(onpick).toHaveBeenLastCalledWith('vr');
    await fireEvent.click(vr!.querySelector('[data-fig="margin"]')!);
    expect(onpick).toHaveBeenCalledTimes(2);
    vr!.querySelector('a.pm__open')!.addEventListener('click', (e) => e.preventDefault());
    await fireEvent.click(vr!.querySelector('a.pm__open')!);
    expect(onpick).toHaveBeenCalledTimes(2);
  });
});
