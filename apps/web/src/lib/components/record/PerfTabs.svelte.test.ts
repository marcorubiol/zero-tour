import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import PerfTabs, { type PerfTabItem } from './PerfTabs.svelte';
import { perfPanelId, type PerfTab } from './perf-tabs';

const tabs: PerfTabItem[] = [
  { id: 'hoja', label: 'Hoja de ruta' },
  { id: 'viaje', label: 'Viaje' },
  { id: 'equipo', label: 'Equipo', flag: 'choque' },
  { id: 'gestion', label: 'Gestión', count: 2 },
];

function draw(active: PerfTab, onselect = vi.fn()) {
  // Scoped to this render's own container: the suite does not clear the body between tests.
  const { container } = render(PerfTabs, { tabs, active, label: 'Apartados de la función', onselect });
  const list = within(container).getByRole('tablist', { name: 'Apartados de la función' });
  const all = within(container).getAllByRole('tab');
  return { list, all, onselect };
}

describe('PerfTabs', () => {
  it('is a tablist of four icon sections, the open one selected and the only Tab stop', () => {
    const { all } = draw('equipo');
    expect(all).toHaveLength(4);
    expect(all.filter((el) => el.getAttribute('aria-selected') === 'true').map((el) => el.id)).toEqual(['perf-tab-equipo']);
    expect(all.map((el) => el.tabIndex)).toEqual([-1, -1, 0, -1]);
  });

  it('each tab names its panel and renders an icon', () => {
    const { all } = draw('hoja');
    expect(all.map((el) => el.getAttribute('aria-controls'))).toEqual(tabs.map((tab) => perfPanelId(tab.id)));
    for (const el of all) expect(el.querySelector('svg')).not.toBeNull();
  });

  it('wears the viewtabs class contract', () => {
    const { list, all } = draw('hoja');
    expect(list.className).toContain('viewtabs');
    for (const el of all) expect(el.className).toContain('viewtabs__tab');
  });

  it('says a clash with a word on its tab and a figure only where there is something to count', () => {
    const { all } = draw('hoja');
    expect(all[2]!.textContent).toContain('choque');
    expect(all[3]!.querySelector('.ftabs__n')!.textContent).toBe('2');
    expect(all[0]!.querySelector('.ftabs__n')).toBeNull();
  });

  it('a click asks for its tab; the arrows step, wrap, and focus follows', async () => {
    const { all, onselect } = draw('gestion');
    await fireEvent.click(all[1]!);
    expect(onselect).toHaveBeenLastCalledWith('viaje');
    await fireEvent.keyDown(all[3]!, { key: 'ArrowRight' });
    expect(onselect).toHaveBeenLastCalledWith('hoja');
    expect(document.activeElement).toBe(all[0]);
    await fireEvent.keyDown(all[3]!, { key: 'Home' });
    expect(onselect).toHaveBeenLastCalledWith('hoja');
    await fireEvent.keyDown(all[3]!, { key: 'End' });
    expect(onselect).toHaveBeenLastCalledWith('gestion');
  });
});
