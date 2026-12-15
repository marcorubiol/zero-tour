import { QueryClient } from '@tanstack/svelte-query';
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { conversationListQueryOptions } from '$lib/conversation-list-query';
import { appLocale, t } from '$lib/i18n';
import ConversationTable from './ConversationTable.svelte';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it.each([{ etiqueta: 'sales' }, { zona: 'Vic' }, { clase: 'solo' }, { etapa: 'waiting' as const }])(
  'una lista vacía con %o dice que no hay coincidencias',
  (filters) => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(conversationListQueryOptions(filters, 0).queryKey, { total: 0, items: [] });
    render(ConversationTable, {
      props: { filters, importEmptyState: true },
      context: new Map([['$$_queryClient', client]]),
    });
    expect(screen.getByText(t('conversations.no_match', appLocale()))).toBeTruthy();
  },
);

it('no se puede seleccionar una página anterior mientras se lee la nueva', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  client.setQueryData(conversationListQueryOptions({}, 0).queryKey, {
    total: 1, items: [{ id: 'c', project_id: 'p', tags: [], relation: 'never' }],
  });
  const view = render(ConversationTable, {
    props: { filters: {}, selectable: true },
    context: new Map([['$$_queryClient', client]]),
  });
  const boxes = () => screen.getAllByRole('checkbox') as HTMLInputElement[];
  expect(boxes().map((box) => box.disabled)).toEqual([false, false]);
  await view.rerender({ filters: { q: 'Vic' }, selectable: true });
  expect(boxes().map((box) => box.disabled)).toEqual([true, true]);
});
