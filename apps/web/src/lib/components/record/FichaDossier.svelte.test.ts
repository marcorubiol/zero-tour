import { fireEvent, render, within } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import FichaDossier, { type DossierCell } from './FichaDossier.svelte';
import { perfDoorTarget } from './perf-tabs';

it('selects only the requested block in the phone dock, including consecutive jumps within one tab', async () => {
  const cells: DossierCell[] = [
    { key: 'roadsheet', title: 'Hoja de ruta', door: 'Hoja', subtitle: '' },
    { key: 'venue', title: 'Sala', subtitle: '' },
    { key: 'papers', title: 'Papeles', subtitle: '' },
    { key: 'money', title: 'Dinero', subtitle: '' },
  ];
  const ondoor = vi.fn(perfDoorTarget);
  const { container, rerender } = render(FichaDossier, { cells, doors: true, locale: 'es', ondoor });
  const dock = within(container);
  expect(dock.queryByRole('button', { pressed: true })).toBeNull();

  for (const cell of cells) {
    const button = dock.getByRole('button', { name: cell.door ?? cell.title });
    await fireEvent.click(button);
    expect(ondoor).toHaveBeenLastCalledWith(cell.key);
    await rerender({ activeSection: ondoor.mock.results.at(-1)!.value.door });
    expect(dock.getByRole('button', { pressed: true })).toBe(button);
  }
});
