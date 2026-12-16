import { QueryClient } from '@tanstack/svelte-query';
import { render } from '@testing-library/svelte';
import { tick } from 'svelte';
import { expect, it, vi } from 'vitest';
import { page } from '$app/state';
import { activeProjectsQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
import LinePage from './+page.svelte';

vi.mock('$app/state', async () => {
  const { SvelteURL } = await import('svelte/reactivity');
  return { page: {
    params: { workspace: 'cia', slug: 'obra', line: 'temporada' },
    url: new SvelteURL('https://example.test/app/cia/project/obra/line/temporada'),
  } };
});
vi.mock('$env/dynamic/public', () => ({ env: {} }));
vi.mock('$lib/api', () => ({ mutateJSON: vi.fn(), fetchJSON: vi.fn() }));
vi.mock('$lib/session.svelte', () => ({ getAccessToken: vi.fn(async () => null) }));
vi.mock('$lib/components/line/ConversationsModule.svelte', () => ({ default: vi.fn() }));
vi.mock('$lib/components/line/PlannerModule.svelte', () => ({ default: vi.fn() }));
vi.mock('$lib/components/line/TasksModule.svelte', () => ({ default: vi.fn() }));
vi.mock('$lib/components/line/MaterialsModule.svelte', () => ({ default: vi.fn() }));

it('links back to the show and waits for the Notes anchor before checking edit permission', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(workspacesQueryOptions().queryKey, { items: [{ id: 'w', slug: 'cia' }] });
  client.setQueryData(activeProjectsQueryOptions().queryKey, { items: [{ id: 'p', workspace_id: 'w', slug: 'obra', name: 'Obra' }] });
  client.setQueryData(['lines', { project_id: 'p' }], {
    items: [{ id: 'l', slug: 'temporada', name: 'Temporada', kind: 'campaign', project_id: 'p', workspace_id: 'w' }],
  });
  client.setQueryData(['line-eng-stats', 'l'], { total: 0, items: [] });
  const { container } = render(LinePage, { context: new Map([['$$_queryClient', client]]) });
  const current = () => container.querySelector('a[aria-current="location"]')?.getAttribute('href');
  expect(container.querySelector('.record-head__crumbs')).toBeNull();
  expect(container.querySelector('a[href="/app/cia/project/obra/"]')?.textContent).toBe('Obra');
  expect(current()).toBe('#mod-conversations');
  expect(client.getQueryState(['line-notes-perm', 'p'])).toBeUndefined();
  page.url.hash = '#mod-notes';
  await tick();
  expect(current()).toBe('#mod-notes');
  expect(client.getQueryState(['line-notes-perm', 'p'])).toBeDefined();
});
