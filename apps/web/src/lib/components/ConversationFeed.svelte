<script lang="ts">
  /**
   * La lista de chats de Conversaciones (ADR-176; antes «Todas», ADR-138 fase
   * 3): las conversaciones con fuera y los hilos de los bolos en una sola
   * lista, cada una con la regla de lectura de su tabla (`conversation_feed`).
   * Lo que tiene nuevos arriba, después lo que te toca, después lo último
   * (`comparePide`). El hilo del equipo de una sala no es una fila: sus
   * nuevos se suman a los de su conversación y se lee dentro de ella.
   *
   * `tag` acota: una etiqueta (las de la conversación), o `team`, sólo los
   * hilos de los bolos (el chip Equipo). Se escribe en la ficha, y abrirla
   * la deja leída; desde la fila, sólo «Ya está» (`ChatDone`), a quien edita.
   * Cada fila dice con quién en palabras (`chatWho`, ADR-177 § 2 y § 3); un
   * hilo de bolo lleva el `IdentityMark` de su espectáculo. Sin realtime (ADR-083 §2): se recarga al
   * volver a la pestaña y cada 30 s, como los hilos.
   */

  import { createQueries, createQuery, keepPreviousData } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import Checkbox from '$lib/components/Checkbox.svelte';
  import { conversationListQueryOptions, CONVERSATION_LIST_LIMIT, type ConversationFilters } from '$lib/conversation-list-query';
  import { conversationTitle, relationInputOf, type ConversationItem } from '$lib/conversation';
  import { isHoldStatus } from '$lib/performance';
  import { boloLabel, nearestBolo } from '$lib/conversation-row';
  import { compareOrder } from '$lib/conversation-order';
  import ChatRow from '$lib/components/ChatRow.svelte';
  import ChatDone from '$lib/components/ChatDone.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import ConversationsImportEmpty from '$lib/components/ConversationsImportEmpty.svelte';
  import Button from '$lib/components/Button.svelte';
  import { localDayISO, viewerTimeZone } from '$lib/datetime';
  import { t, type Locale } from '$lib/i18n';
  import { chatLine, chatLast, chatNextStep, chatTurn, chatWhen, chatWho, type ChatContext } from '$lib/chat-row';
  import { lastEventAt, relationLabel } from '$lib/conversation-relation';
  import { SALES, TEAM, keyLabel, type WorkspaceTag } from '$lib/conversation-tags';
  import { feedKey, feedSections, feedTurnRow, type ConversationFeedView, type FeedConversationView, type FeedThreadRow } from '$lib/conversation-feed';
  import { FEED_PAGE, conversationFeedQueryOptions } from '$lib/conversation-feed-query';
  import { THREAD_REFRESH_MS, boloDays, feedHref, feedThreadName, feedTitle, groupHref } from '$lib/threads';

  type Selected = Pick<ConversationItem, 'id' | 'project_id'>;
  interface Props {
    optionFilters?: ConversationFilters;
    onexit?: () => void;
    onoption?: (item: ConversationItem, event: MouseEvent) => void;
    selectable?: boolean;
    selected?: Selected[];
    /** El alcance de la barra lateral; vacío = todo. */
    filters: { projectIds: string[]; workspaceIds: string[]; enabled: boolean };
    /** La búsqueda, ya con su pausa. */
    q: string;
    /** Una etiqueta, `team` (los hilos de los bolos) o null (todo). */
    tag?: string | null;
    workspaceSlugById: Map<string, string>;
    projectNameById: Map<string, string>;
    /** Con varios proyectos en el alcance, la fila dice de cuál es. */
    showProject?: boolean;
    /** Las etiquetas del alcance, para nombrar las de cada fila. */
    tagNames: readonly WorkspaceTag[];
    locale: Locale;
    /** Who can add one: an empty scope says «Trae tu agenda» instead of «nothing yet». */
    importEmptyState?: boolean;
    /** Who edits conversations: a row that needs a reply offers «Ya está». */
    editable?: boolean;
    /** The identity of a project, for a bolo thread's mark (ADR-177 § 3). */
    projectMark?: (id: string) => { accent: string; initials?: string | null; name: string } | null;
    /** After «Ya está» or its undo: the lists read again. */
    onchange?: () => void;
    /** La conversación abierta al lado (escritorio). */
    activeId?: string | null;
    /** Abrir al lado en vez de navegar; sin ella, el enlace va a la ficha. */
    onopen?: (c: FeedConversationView, event: MouseEvent) => void;
    /** The bolo thread open beside, as `<performance>/<facet or ''>`. */
    activeThread?: string | null;
    /** Open a bolo's thread beside, as a group; without it, its group page. */
    onopenthread?: (th: FeedThreadRow, event: MouseEvent) => void;
  }

  let {
    filters,
    optionFilters,
    onoption,
    onexit,
    selectable = false,
    selected = $bindable([]),
    q,
    tag = null,
    workspaceSlugById,
    projectNameById,
    showProject = false,
    tagNames,
    locale,
    importEmptyState = false,
    editable = false,
    projectMark,
    onchange,
    activeId = null,
    onopen,
    activeThread = null,
    onopenthread,
  }: Props = $props();

  const tz = viewerTimeZone();
  const PAGE = FEED_PAGE;
  let limit = $state(PAGE);
  // Otra búsqueda, otro alcance u otra etiqueta empiezan por la primera página.
  let scopeKey = $derived(JSON.stringify([filters.projectIds, filters.workspaceIds, q, tag]));
  $effect(() => {
    void scopeKey;
    limit = PAGE;
  });

  const feedQuery = createQuery(
    ownedStore(() => ({
      // One builder for key and URL ($lib/conversation-feed-query): the frame warms this read.
      ...conversationFeedQueryOptions(filters, { q, limit, tag }),
      enabled: filters.enabled && !optionFilters,
      refetchInterval: THREAD_REFRESH_MS,
      // «Ver más» no vacía la lista mientras llega la página siguiente.
      placeholderData: keepPreviousData,
    })),
  );

  // «Bolo» also includes firm deals. Only the list read includes every
  // booking, so project its existing pages here without changing their keys.
  const stages = ['bolo', 'talking'] as const;
  const optionScope = $derived(JSON.stringify(optionFilters));
  let extra = $state<{ scope: string; offsets: { bolo: number; talking: number } }>();
  const offsets = $derived(extra?.scope === optionScope ? extra.offsets : { bolo: 0, talking: 0 });
  const pages = createQueries({
    queries: ownedStore(() => optionFilters ? stages.flatMap((etapa) =>
      Array.from({ length: offsets[etapa] + 1 }, (_, i) => ({
        ...conversationListQueryOptions<ConversationItem>({ ...optionFilters, etapa }, i * CONVERSATION_LIST_LIMIT),
        enabled: filters.enabled,
      })),
    ) : []),
  });
  const pending = $derived($pages.some((p) => p.isPending));
  const failed = $derived($pages.find((p) => p.isError));
  const more = $derived(stages.filter((stage) => {
    const page = $pages[stage === 'bolo' ? offsets.bolo : $pages.length - 1]?.data;
    return page && page.total > (offsets[stage] + 1) * CONVERSATION_LIST_LIMIT;
  }));
  function moreOptions() {
    const next = { ...offsets };
    for (const stage of more) next[stage]++;
    extra = { scope: optionScope, offsets: next };
  }
  const options = $derived.by(() => {
    const now = new Date();
    const today = localDayISO(now);
    const seen = new Set<string>();
    const matches = $pages.flatMap((page) => (page.data?.items ?? []).flatMap((item) => {
      if (seen.has(item.id)) return [];
      const holds = item.bolos?.filter((b) =>
        isHoldStatus(b.status) && ((b.last_performed_at ?? b.first_performed_at)?.slice(0, 10) ?? today) >= today);
      const hold = nearestBolo(holds ?? [], now);
      // A dormant exchange or a past deal alone is not an active negotiation.
      if (!hold && !(item.stage === 'talking' && item.relation === 'talking')) return [];
      seen.add(item.id);
      const line = chatLine(item, now, locale);
      const due = line.turn?.reason === 'reply' || line.turn?.reason === 'follow_up' ? line.turn.reason : null;
      const at = lastEventAt(relationInputOf(item));
      return [{
        item, line, at, hold, due, title: conversationTitle(item), id: item.id, city: item.place?.city,
        unread: item.unread_count ?? 0, lastAt: at ?? item.created_at, nextActionAt: item.next_action_at,
        dueAt: due === 'reply' ? at : item.next_action_at,
      }];
    }));
    return matches.sort(compareOrder(optionFilters?.orden ?? 'pide'));
  });
  const picked = $derived(new Set(selected.map((s) => s.id)));
  function optionKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    if (e.key === 'Escape' && selectable) {
      e.preventDefault();
      onexit?.();
      return;
    }
    const li = (e.target as HTMLElement).closest('li');
    if (!li) return;
    const dest = e.key === 'ArrowDown' ? li.nextElementSibling : e.key === 'ArrowUp' ? li.previousElementSibling : null;
    if (dest) {
      e.preventDefault();
      dest.querySelector<HTMLElement>(selectable ? '.chat__pick input' : '.chat__title')?.focus();
    } else if (selectable && e.key === 'x') {
      e.preventDefault();
      li.querySelector<HTMLInputElement>('.chat__pick input')?.click();
    }
  }
  function toggle(items: Selected[]) {
    const remove = items.every((i) => picked.has(i.id));
    const ids = new Set(items.map((i) => i.id));
    selected = remove ? selected.filter((s) => !ids.has(s.id)) : [...selected, ...items.filter((i) => !picked.has(i.id))];
  }
  export function togglePage() {
    if (!pending) toggle(options.map((row) => row.item));
  }

  let feed = $derived($feedQuery.data ?? null);
  // A conversation's own team thread lives inside it: never a row of its own.
  let rows = $derived((feed?.items ?? []).filter((r) => r.kind === 'conversation' || r.anchor_kind !== 'conversation'));

  function author(view: ConversationFeedView, th: FeedThreadRow): string {
    const id = th.last_message.author_id;
    if (id && id === view.me) return t('threads.you', locale);
    return (id && view.authors[id]) || t('threads.someone', locale);
  }

  function href(c: FeedConversationView | ConversationItem): string | null {
    const ws = workspaceSlugById.get(c.workspace_id);
    // What is new is only the team's: the conversation opens on its team thread.
    return ws ? `/app/${ws}/conversation/${c.id}${(c.thread_unread ?? 0) > 0 && (c.event_unread ?? 0) === 0 ? '#team' : ''}` : null;
  }

  function unreadLabel(n: number): string | null {
    return n > 0 ? t(n === 1 ? 'threads.unread_one' : 'threads.unread', locale, { n }) : null;
  }

  /** Quién dijo lo último: la regla de toda fila de chat (`chatLast`). */
  const lastOf = (c: FeedConversationView) => chatLast(c, locale);

  const turnOf = (c: FeedConversationView) => chatTurn({ ...feedTurnRow(c), next_action_at: c.next_action_at }, new Date(), locale);

  /**
   * Todo, sin acotar a una etiqueta, va en dos secciones (diseño 2026-11-05):
   * lo que nos toca y lo demás. El turno se dice una vez, en el rótulo, y no
   * en cada fila; el orden de dentro es el del servidor.
   */
  let sectioned = $derived(!tag);
  let split = $derived(feedSections(rows, sectioned));
  /** El proyecto, sólo cuando las filas son de varios (el ámbito puede tener varios y la lista uno). */
  let mixedProjects = $derived(new Set(rows.map((r) => r.project_id)).size > 1);
  /** La etiqueta sólo se nombra en la fila cuando la lista las mezcla. */
  let mixedTags = $derived(
    new Set(rows.filter((r) => r.kind === 'conversation').map((r) => (r as FeedConversationView).tags[0] ?? SALES)).size > 1,
  );

  /**
   * Lo que la fila añade a su nombre y a lo último: el seguimiento (nos toca
   * sin que nos hayan escrito) o su día si está por venir, el proyecto si hay varios, la etiqueta si se
   * mezclan. El turno lo dice la sección; con una etiqueta acotada, el turno
   * sigue en la fila, en tinta si nos toca.
   */
  function contextOf(c: FeedConversationView): ChatContext[] {
    const turn = turnOf(c);
    const out: ChatContext[] = [];
    if (turn && (!sectioned || turn.reason === 'follow_up')) out.push({ text: turn.text, ink: turn.ink });
    const next = chatNextStep(c, new Date(), locale);
    if (next) out.push({ text: next });
    // A search is a cut across tags: there the row says its own.
    if (!tag && (mixedTags || q !== '')) out.push({ text: keyLabel(c.tags[0] ?? SALES, tagNames, locale) });
    if (!sectioned && !turn && c.relation && c.last) out.push({ text: relationLabel(c.relation, locale) });
    return out;
  }

  function threadContext(th: FeedThreadRow): { text: string }[] {
    // Under the Equipo chip the word is the chip's; in Todo it says what the row is.
    const out = tag === TEAM ? [] : [{ text: t('conversations.view_team', locale) }];
    if (th.bolo?.first_day) out.push({ text: boloDays(th.bolo.first_day, th.bolo.last_day, locale) });
    if (showProject && mixedProjects) {
      const p = projectNameById.get(th.project_id);
      if (p) out.push({ text: p });
    }
    return out;
  }
</script>

<section class="cfeed" aria-busy={optionFilters ? pending : $feedQuery.isLoading} aria-label={t('conversations.feed_aria', locale)} data-testid="conversation-feed">
  {#snippet feedRow(row: (typeof rows)[number])}
    <li data-testid="feed-row" data-kind={row.kind}>
      {#if row.kind === 'conversation'}
        {@const l = lastOf(row)}
        {@const who = chatWho({ kind: row.org_kind, solo: row.solo, city: row.city }, locale)}
        <ChatRow
          href={href(row)}
          title={row.title ?? '—'}
          shape={who.shape}
          kind={who.kind}
          words={who.words}
          details={{ project: projectMark?.(row.project_id), stage: row.stage ? t(`stage.${row.stage}`, locale) : undefined }}
          due={!!row.due}
          dueLabel={row.due ? t('stage.due', locale) : null}
          at={row.last_at}
          when={row.last_at ? chatWhen(row.last_at, locale, tz) : ''}
          unread={row.unread_count}
          unreadLabel={unreadLabel(row.unread_count)}
          lead={l.lead}
          last={l.last}
          context={contextOf(row)}
          active={activeId === row.id}
          onopen={onopen ? (e) => onopen(row, e) : undefined}
          act={editable && onchange && row.due === 'reply' ? done : undefined}
        />
        {#snippet done()}
          <ChatDone conversationId={row.id} name={row.title ?? ''} {locale} refresh={onchange!} />
        {/snippet}
      {:else}
        <ChatRow
          href={groupHref(row, workspaceSlugById.get(row.workspace_id)) ?? feedHref(row, workspaceSlugById.get(row.workspace_id))}
          title={[feedTitle(row), feedThreadName(row, locale)].filter(Boolean).join(' · ')}
          group
          mark={projectMark?.(row.project_id) ?? null}
          at={row.last_message_at}
          when={chatWhen(row.last_message_at, locale, tz)}
          unread={row.unread_count}
          unreadLabel={unreadLabel(row.unread_count)}
          lead={author(feed!, row)}
          last={row.last_message.body}
          context={threadContext(row)}
          active={activeThread !== null && activeThread === `${row.bolo?.performance_id}/${row.facet_id ?? ''}`}
          onopen={onopenthread ? (e) => onopenthread(row, e) : undefined}
        />
      {/if}
    </li>
  {/snippet}
  {#if optionFilters}
    <p class="cfeed__note">{t('chat.option_scope', locale)}</p>
    {#if selectable && options.length}
      <Checkbox checked={options.every((r) => picked.has(r.id))} disabled={pending}
        label={t('mailout.pick_page', locale)} onchange={togglePage} />
    {/if}
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <ul class="crow-list crow-list--chat" data-testid="conversation-list" aria-busy={pending} onkeydown={optionKey}>
      {#each options as row (row.id)}
        {@const { item, at, line, title, hold, due, unread } = row}
        <li data-testid="conversation-row">
          <ChatRow href={href(item)} {title} shape={line.shape} kind={line.kind} words={line.words}
            details={{ project: projectMark?.(item.project_id), stage: hold ? boloLabel(hold, locale) : t('stage.talking', locale) }}
            {at} when={at ? chatWhen(at, locale, tz) : ''} {unread} unreadLabel={unreadLabel(unread)}
            lead={line.lead} last={line.last} due={!!due} dueLabel={t('stage.due', locale)}
            active={activeId === item.id} onopen={onoption ? (e) => onoption(item, e) : undefined}
            picking={selectable} picked={picked.has(item.id)}
            act={editable && !selectable && onchange && due === 'reply' ? done : undefined}>
            {#snippet pick()}
              <Checkbox checked={picked.has(item.id)} ariaLabel={t('mailout.pick_one', locale, { name: title })} onchange={() => toggle([item])} />
            {/snippet}
          </ChatRow>
          {#snippet done()}
            <ChatDone conversationId={item.id} name={title} {locale} refresh={onchange!} />
          {/snippet}
        </li>
      {/each}
    </ul>
    {#if failed}
      <p class="load-fail" role="alert">{t('conversations.feed_error', locale)}
        <Button size="xs" variant="secondary" onclick={() => void failed?.refetch()}>{t('ui.retry', locale)}</Button>
      </p>
    {:else if pending}
      <EmptyLine busy text={t('conversations.loading', locale)} />
    {:else if more.length}
      <Button size="s" variant="secondary" onclick={moreOptions}>{t('conversations.feed_more', locale)}</Button>
    {:else if !options.length}
      <EmptyLine text={t('conversations.no_match', locale)} />
    {/if}
  {:else if $feedQuery.isLoading}
    <EmptyLine busy text={t('conversations.loading', locale)} />
  {:else if $feedQuery.isError}
    <p class="load-fail" role="alert">
      {t('conversations.feed_error', locale)}
      <Button size="xs" variant="secondary" onclick={() => void $feedQuery.refetch()}>{t('ui.retry', locale)}</Button>
    </p>
  {:else if feed && rows.length === 0}
    {#if importEmptyState && !q && !tag}
      <!-- The scope has nothing at all: the first-time empty, as the table says it. -->
      <ConversationsImportEmpty {locale} />
    {:else}
      <EmptyLine text={t(q ? 'conversations.feed_no_match' : tag === TEAM ? 'chat.team_empty' : 'conversations.feed_empty', locale)} />
    {/if}
  {:else if feed}
    {#if sectioned && split.ours.length > 0}
      <!-- «Our turn» in the pass's voice (Marco, 23-11-2026): the title in the
           serif, no figure, and each row in its soft box, as in Hoy. -->
      <h3 class="block-head__title cfeed__head" data-testid="feed-section" data-section="ours">
        {t('chat.section_ours', locale)}
      </h3>
      <ul class="crow-list crow-list--chat cfeed__ours">
        {#each split.ours as row (feedKey(row))}{@render feedRow(row)}{/each}
      </ul>
      {#if split.rest.length > 0}
        <h3 class="block-title block-title--s cfeed__head" data-testid="feed-section" data-section="rest">
          {t('chat.section_rest', locale)}{#if !feed.more}{' '}· {split.restConversations}{#if split.groups > 0}{' '}{t(
                split.groups === 1 ? 'chat.section_groups_one' : 'chat.section_groups',
                locale,
                { n: split.groups },
              )}{/if}{/if}
        </h3>
      {/if}
    {/if}
    <ul class="crow-list crow-list--chat">
      {#each split.rest as row (feedKey(row))}{@render feedRow(row)}{/each}
    </ul>
    {#if tag === TEAM}
      <p class="cfeed__note">{t('chat.team_note', locale)}</p>
    {/if}
    {#if feed.more}
      <div class="cfeed__more">
        <Button size="s" variant="secondary" loading={$feedQuery.isFetching} onclick={() => (limit = Math.min(limit + PAGE, 500))}
          >{t('conversations.feed_more', locale)}</Button
        >
      </div>
    {/if}
  {/if}
</section>

<style>
  @layer components {
    .cfeed__note {
      margin: var(--space-s) 0 0;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    /* The section's word: the one place a list speaks in mono capitals. */
    .cfeed__head {
      display: block;
      margin: var(--space-m) 0 var(--space-xs);
      padding-inline: var(--space-s);
    }
    .cfeed__head:first-child {
      margin-block-start: 0;
    }
    .cfeed__ours {
      display: grid;
      gap: var(--space-2xs);
      margin-block-end: var(--space-s);
    }
    .cfeed__ours > :global(li) {
      border-radius: var(--radius-m);
      background: var(--bg-box);
      overflow: hidden;
    }
    .cfeed__ours > :global(li + li)::before {
      content: none;
    }
    .cfeed__more {
      margin-block-start: var(--space-s);
    }
  }
</style>
