import { fireEvent, render, within } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import ProjectTabs, { type ProjectTabItem } from './ProjectTabs.svelte';
import { PROJECT_PANEL_ID, type ProjectTab } from '$lib/project-tabs';

const tabs: ProjectTabItem[] = [
  { id: 'resumen', label: 'Resumen' },
  { id: 'bolos', label: 'Bolos', count: 3 },
  { id: 'lineas', label: 'Líneas', count: 0 },
  { id: 'equipo', label: 'Equipo' },
  { id: 'rider', label: 'Rider y ficha' },
  { id: 'publico', label: 'Público' },
];

function draw(active: ProjectTab, onselect = vi.fn()) {
  // Scoped to this render's own container: the suite does not clear the body between tests.
  const { container } = render(ProjectTabs, { tabs, active, label: 'Apartados de la ficha', onselect });
  const list = within(container).getByRole('tablist', { name: 'Apartados de la ficha' });
  const all = within(container).getAllByRole('tab');
  return { list, all, onselect };
}

describe('ProjectTabs', () => {
  it('is a tablist of six tabs, the open one selected and the only Tab stop', () => {
    const { all } = draw('bolos');
    expect(all).toHaveLength(6);
    expect(all.filter((el) => el.getAttribute('aria-selected') === 'true').map((el) => el.id)).toEqual(['project-tab-bolos']);
    expect(all.map((el) => el.tabIndex)).toEqual([-1, 0, -1, -1, -1, -1]);
  });

  it('each tab names the panel it opens, by the block\'s own anchor', () => {
    const { all } = draw('resumen');
    expect(all.map((el) => el.getAttribute('aria-controls'))).toEqual(tabs.map((tab) => PROJECT_PANEL_ID[tab.id]));
    expect(all[3]!.getAttribute('aria-controls')).toBe('team');
  });

  it('draws a figure only where there is something to count', () => {
    const { all } = draw('resumen');
    expect(all[1]!.querySelector('.ptabs__n')!.textContent).toBe('3');
    expect(all[2]!.querySelector('.ptabs__n')).toBeNull();
    expect(all[0]!.querySelector('.ptabs__n')).toBeNull();
  });

  it('wears the view tabs: a rule under the open one, never an underline of its own', () => {
    const { list, all } = draw('resumen');
    expect(list.className).toContain('viewtabs');
    for (const el of all) expect(el.className).toContain('viewtabs__tab');
  });

  it('a click asks for its tab', async () => {
    const { all, onselect } = draw('resumen');
    await fireEvent.click(all[4]!);
    expect(onselect).toHaveBeenCalledWith('rider');
  });

  it('the arrows step and wrap, Home and End go to the ends, and focus follows', async () => {
    const { all, onselect } = draw('publico');
    await fireEvent.keyDown(all[5]!, { key: 'ArrowRight' });
    expect(onselect).toHaveBeenLastCalledWith('resumen');
    expect(document.activeElement).toBe(all[0]);
    await fireEvent.keyDown(all[5]!, { key: 'ArrowLeft' });
    expect(onselect).toHaveBeenLastCalledWith('rider');
    await fireEvent.keyDown(all[5]!, { key: 'Home' });
    expect(onselect).toHaveBeenLastCalledWith('resumen');
    await fireEvent.keyDown(all[5]!, { key: 'End' });
    expect(onselect).toHaveBeenLastCalledWith('publico');
  });

  it('any other key is left to the page', async () => {
    const { all, onselect } = draw('resumen');
    await fireEvent.keyDown(all[0]!, { key: 'Enter' });
    await fireEvent.keyDown(all[0]!, { key: 'b' });
    expect(onselect).not.toHaveBeenCalled();
  });
});
