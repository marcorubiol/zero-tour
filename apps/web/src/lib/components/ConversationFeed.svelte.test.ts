import { QueryClient } from '@tanstack/svelte-query';
import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import { conversationListQueryOptions } from '$lib/conversation-list-query';
import ChatRow, { chatProject } from './ChatRow.svelte';
import ConversationFeed from './ConversationFeed.svelte';
import ConversationTable from './ConversationTable.svelte';

const project = chatProject({ name: 'Vol Ras', slug: 'vol-ras', initials: 'VR', accent: '7', icon: 'rings' });
const href = '/app/cia/conversation/a';

describe('Conversaciones (ADR-349)', () => {
  it('keeps the activity time as well as a future follow-up, stage, place and project', () => {
    const { container } = render(ChatRow, {
      props: {
        href, title: 'Teatre', words: ['sala', 'Girona'], at: '2026-11-03T19:00:00Z', when: '3 nov',
        next: 'mar', nextLabel: 'Volver el martes', due: true, last: '¿El domingo?',
        details: { project, stage: 'Hablando' },
      },
    });
    expect(container.querySelector('.chat__words')?.textContent).toBe('sala · Girona');
    expect(container.querySelector('.mark--mini .mark__name')?.textContent).toBe('Vol Ras');
    expect(container.querySelector('.chat__ctx')?.textContent).toContain('Hablando');
    expect(container.querySelector('time')?.textContent).toBe('3 nov');
    expect(container.querySelector('.chat__when--next')?.textContent).toContain('mar');
    expect(container.querySelector('.chat__dot')).toBeTruthy();
  });

  it('uses the same automatic icon as the scope picker in conversations and gig threads', () => {
    const show = { id: 'p', name: 'ZZZ Difusión Fixture', slug: 'zzz-difusion', status: 'active' };
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const filters = { projectIds: [show.id], workspaceIds: [], enabled: true };
    client.setQueryData(conversationListQueryOptions(filters, 0).queryKey, {
      total: 1, items: [{ id: 'a', project_id: show.id, project: show, organization: { name: 'Teatre' }, tags: [], relation: 'talking' }],
    });
    const table = render(ConversationTable, {
      props: { filters, conversationHref: () => href, projectMark: (_, fallback) => fallback ? chatProject(fallback) : null },
      context: new Map([['$$_queryClient', client]]),
    });
    const thread = render(ChatRow, { href, title: 'Teatre', group: true, mark: chatProject(show) });
    for (const { container } of [table, thread]) {
      expect(container.querySelector('.mark__chip')?.getAttribute('data-icon')).toBe('stage');
    }
  });

  it('combines open holds and active talks, skipping firm, expired and dormant deals across pages', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    const filters = { projectIds: ['p'], workspaceIds: [], enabled: true };
    const item = (id: string, status?: string, day: string | null = null) => ({
      id, workspace_id: 'w', project_id: 'p', organization: { name: id }, tags: [],
      place: { city: 'Girona', kind: 'theatre' }, stage: status ? 'bolo' : 'talking',
      relation: 'talking', bolos: status ? [{ status, first_performed_at: day }] : [],
    });
    const page = (etapa: 'talking' | 'bolo', offset: number, items: unknown[], total: number) =>
      client.setQueryData(conversationListQueryOptions({ ...filters, etapa }, offset).queryKey, { total, items });
    page('bolo', 0, [item('a', 'hold_1'), item('firm', 'confirmed'), item('past', 'hold', '2000-01-01')], 51);
    page('bolo', 50, [item('b', 'hold')], 51);
    page('talking', 0, [item('talk'), { ...item('cold'), relation: 'dormant' }], 2);
    const onoption = vi.fn((_, event: MouseEvent) => event.preventDefault());
    const { container, getByText, rerender } = render(ConversationFeed, {
      props: {
        filters, optionFilters: filters, q: '', locale: 'es', tagNames: [], projectMark: () => project, onoption,
        workspaceSlugById: new Map([['w', 'cia']]), projectNameById: new Map([['p', project.name]]),
      },
      context: new Map([['$$_queryClient', client]]),
    });
    const titles = () => [...container.querySelectorAll('.chat__title')].map((e) => e.textContent);
    expect(titles()).toEqual(['a', 'talk']);
    expect(container.querySelectorAll('.mark__chip[data-icon="rings"]')).toHaveLength(2);
    await fireEvent.click(getByText('a'));
    expect(onoption).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }), expect.anything());
    await fireEvent.click(getByText('Ver más'));
    await vi.waitFor(() => expect(titles()).toEqual(['a', 'b', 'talk']));
    await rerender({ selectable: true });
    const boxes = () => [...container.querySelectorAll<HTMLInputElement>('.chat__pick input')];
    await fireEvent.click(container.querySelector<HTMLInputElement>('input')!);
    expect(boxes().filter((b) => b.checked)).toHaveLength(3);
  });
});
