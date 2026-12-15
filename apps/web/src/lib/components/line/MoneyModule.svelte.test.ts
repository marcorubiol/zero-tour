import { QueryClient } from '@tanstack/svelte-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { appLocale, t } from '$lib/i18n';
import MoneyModule from './MoneyModule.svelte';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('no da por cerrado el resultado sin otros ingresos y permite volver a leerlos', async () => {
  let finish!: (response: Response) => void;
  const income = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.startsWith('/api/payments')) return income();
    if (url.startsWith('/api/expenses')) return Response.json({
      items: [{ id: 'e', line_id: 'l', amount: 20, currency: 'EUR', category: 'other', description: 'Cena' }],
    });
    return Response.json({ items: [] });
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(MoneyModule, {
    props: {
      line: { id: 'l', slug: 'gira', name: 'Gira', kind: 'tour', project_id: 'p', workspace_id: 'w' },
      title: 'Cuentas', workspaceSlug: 'cia',
    },
    context: new Map([['$$_queryClient', client]]),
  });
  await screen.findByText('Cena');
  expect(screen.queryByTestId('line-result')).toBeNull();
  finish(Response.json({}, { status: 500 }));
  expect((await screen.findByRole('alert')).textContent).toContain(t('books.err_income', appLocale()));
  expect(screen.queryByTestId('line-result')).toBeNull();
  await fireEvent.click(screen.getByText(t('ui.retry', appLocale())));
  await waitFor(() => expect(income).toHaveBeenCalledTimes(2));
  finish(Response.json({ items: [{ id: 'i', line_id: 'l', amount: 60 }] }));
  expect((await screen.findByTestId('line-result')).textContent).toContain('40');
});
