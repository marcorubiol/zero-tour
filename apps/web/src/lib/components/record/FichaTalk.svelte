<script lang="ts">
  /**
   * FichaTalk — «Hablar» en la ficha abierta (Task 201, Marco 01-12).
   *
   * Como máximo dos filas — nunca 7 salas vacías por faceta:
   *   1. «Equipo» (el único hilo interno vivo del bolo), con monograma del
   *      espectáculo, último mensaje, no leídos y garantía «Solo el equipo ·
   *      <Sala> no lo ve».
   *   2. «<Sala>» (la conversación externa con la sala, si existe), con
   *      `ChatMonogram` y «Con la sala · ellos lo leen».
   *
   * Arriba, si hay mensajes fijados en el hilo del equipo, aparece la franja
   * «Información importante» (máx. 2 visibles); tocar uno abre el chat en ese
   * mensaje exacto.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import type { ProjectIdentity } from '$lib/utils/identity';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import ChatMonogram from '$lib/components/ChatMonogram.svelte';
  import Avatar from '$lib/components/Avatar.svelte';
  import { messageFailed } from '$lib/components/MessageItem.svelte';
  import { accentVar, accentVarFor } from '$lib/utils/accent';
  import {
    MESSAGE_MAX,
    THREAD_REFRESH_MS,
    filterBoloThreads,
    messageWhen,
    messagesByThread,
    type BoardView,
    type MessageCreate,
    type ThreadMessage,
  } from '$lib/threads';
  import { viewerTimeZone } from '$lib/datetime';

  interface Props {
    /** The performance whose bolo's team thread it opens; null: only the conversation. */
    performanceId?: string | null;
    /** The show/project of this performance, for the team's IdentityMark. */
    project?: ProjectIdentity | null;
    /** Venue name for the explicit «<Sala> no lo ve» guarantee. */
    venueName?: string | null;
    /** City of this performance (anchors «Chat del equipo · {city}» inside the Ficha). */
    city?: string | null;
    /** People on this gig (renders overlapping mini-avatars instead of the project monogram inside Ficha). */
    people?: readonly { name: string }[];
    /** Show the project IdentityMark instead of team avatars/bubble (for non-Ficha lists). */
    useProjectMark?: boolean;
    /** La conversación con la sala: su nombre y su enlace. */
    conversation?: { name: string; href: string } | null;
    /** Opens TeamChatSheet in place (optionally jumping to a pinned message id). */
    onboard?: ((highlightMessageId?: string) => void) | null;
    /** Opens TeamChatSheet on the venue's tab (ADR-345 § 2); without it the row links to the conversation. */
    onvenue?: (() => void) | null;
    /** Fallback link when no in-place sheet is mounted. */
    boardHref?: string | null;
    /** Show a 1-click inline team quick-reply composer right inside the card. */
    inlineCompose?: boolean;
    locale: Locale;
  }

  let {
    performanceId = null,
    project: show = null,
    venueName = null,
    city = null,
    people = [],
    useProjectMark = false,
    conversation = null,
    onboard = null,
    onvenue = null,
    boardHref = null,
    inlineCompose = false,
    locale,
  }: Props = $props();

  const queryClient = useQueryClient();

  const board = createQuery(
    ownedStore(() => ({
      queryKey: ['bolo-board', performanceId] as const,
      enabled: Boolean(performanceId),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchJSON<BoardView>(`/api/boards/${performanceId}`, signal),
    })),
  );
  let view = $derived($board.data ?? null);
  let project = $derived(show ?? view?.project);
  let teamThread = $derived(view?.bolo ? filterBoloThreads(view.threads).team : null);
  let hasTeam = $derived(Boolean(view?.bolo && teamThread && (onboard || boardHref)));
  let byThread = $derived(messagesByThread(view?.messages ?? []));
  let teamMessages = $derived<ThreadMessage[]>(
    teamThread?.thread_id ? (byThread.get(teamThread.thread_id) ?? []) : [],
  );

  let pinned = $derived.by<ThreadMessage[]>(() =>
    teamMessages
      .filter((m) => Boolean(m.pinned_at) && !m.system)
      .sort((a, b) => Date.parse(b.pinned_at!) - Date.parse(a.pinned_at!)),
  );
  let visiblePinned = $derived(pinned.slice(0, 2));
  let extraPinned = $derived(Math.max(0, pinned.length - visiblePinned.length));

  const viewerTz = viewerTimeZone();
  let lastMessage = $derived<ThreadMessage | null>(teamMessages[teamMessages.length - 1] ?? null);
  let lastLine = $derived.by<string | null>(() => {
    if (!lastMessage?.body?.trim()) return null;
    const author = lastMessage.author_id ? view?.authors?.[lastMessage.author_id] : null;
    const first = author?.trim().split(/\s+/)[0] ?? null;
    const body = lastMessage.body.trim();
    return first ? `${first}: ${body}` : body;
  });
  let lastWhen = $derived<string | null>(
    lastMessage?.created_at ? messageWhen(lastMessage.created_at, locale, viewerTz) : null,
  );

  let effectiveVenue = $derived(venueName || view?.bolo?.venue_name || null);
  let teamGuarantee = $derived(
    effectiveVenue
      ? t('ficha.talk_team_only', locale, { venue: effectiveVenue })
      : t('ficha.talk_team_only_bare', locale),
  );
  let teamChatTitle = $derived(
    city?.trim()
      ? t('ficha.talk_team_city', locale, { city: city.trim() })
      : t('ficha.talk_team_bare', locale),
  );
  /** The faces of the team (ADR-322 § 1), each with the house ring (ADR-324). */
  let teamFaces = $derived(people.slice(0, 3).map((p) => p.name));

  // 1-click inline quick-reply directly inside the Road sheet (no 2nd modal needed).
  let draft = $state('');
  let isTouch = $derived(typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
  const quickSend = createMutation({
    mutationFn: (input: MessageCreate) => mutateJSON<{ message: ThreadMessage }>('POST', '/api/messages', input),
    onSuccess: () => {
      draft = '';
      if (performanceId) void queryClient.invalidateQueries({ queryKey: ['bolo-board', performanceId] });
    },
    onError: (err) => messageFailed(err, 'threads.not_sent', locale),
  });
  function submitQuick(event?: SubmitEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || !view?.bolo || !teamThread || $quickSend.isPending) return;
    $quickSend.mutate({
      anchor_kind: 'bolo',
      anchor_id: view.bolo.id,
      facet_id: teamThread.facet_id,
      performance_id: null,
      body: text,
    });
  }
  function onQuickKey(e: KeyboardEvent) {
    if (!isTouch && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submitQuick();
    }
  }
</script>

{#snippet teamContent()}
  {#if useProjectMark}
    <IdentityMark
      size="var(--chat-mono)"
      accent={project ? accentVarFor(project) : accentVar(view?.bolo?.project_id)}
      initials={project?.initials ?? null}
      icon={project?.icon}
      markMode={project?.mark_mode}
      markUrl={project?.mark_url}
      markStyle={project?.mark_style}
      slug={project?.slug}
      name={project?.name ?? t('threads.team', locale)}
    />
  {:else if teamFaces.length >= 2}
    <span class="avatar-stack talk__avatars" aria-hidden="true">
      {#each teamFaces as face, idx (idx)}
        <Avatar home size="xs" name={face} decorative />
      {/each}
    </span>
  {:else}
    <span class="talk__bubble-ico" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2.25 4.25A2 2 0 0 1 4.25 2.25h7.5a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2H6.5l-3 2.25v-2.25h-.25a1 1 0 0 1-1-1Z" />
        <path d="M5.25 6h5.5M5.25 8.5h3.5" />
      </svg>
    </span>
  {/if}
  <span class="talk__body">
    <span class="talk__top">
      <span class="talk__title">
        <span>{useProjectMark ? t('threads.team', locale) : teamChatTitle}</span>
        <svg
          class="talk__lock"
          viewBox="0 0 16 16"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          ><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg
        >
      </span>
      {#if lastWhen}<span class="talk__when">{lastWhen}</span>{/if}
    </span>
    {#if lastLine}<span class="talk__preview">{lastLine}</span>{/if}
    <span class="talk__bottom">
      <span class="talk__preview talk__preview--empty">{teamGuarantee}</span>
      {#if teamThread && teamThread.unread_count > 0}
        <span class="talk__badge">{teamThread.unread_count}</span>
      {/if}
    </span>
  </span>
{/snippet}

{#if conversation || hasTeam}
  {#snippet venueContent(name: string)}
    <ChatMonogram {name} kind="theatre" />
    <span class="talk__body">
      <span class="talk__top">
        <span class="talk__title">{t('ficha.talk_with_venue', locale, { venue: name })}</span>
      </span>
      <span class="talk__bottom">
        <span class="talk__preview talk__preview--empty">{t('ficha.talk_external', locale)}</span>
      </span>
    </span>
  {/snippet}
  <div class="talk-wrap" data-testid="ficha-talk">
    {#if visiblePinned.length > 0}
      <div class="talk-pinned" data-testid="ficha-pinned">
        <span class="ficha-row__label">{t('ficha.pinned_title', locale)}</span>
        <ul class="talk-pinned__list" role="list">
          {#each visiblePinned as msg (msg.id)}
            <li>
              {#if onboard}
                <button type="button" class="talk-pinned__btn" onclick={() => onboard(msg.id)}>
                  <span class="talk-pinned__body">{msg.body}</span>
                </button>
              {:else}
                <span class="talk-pinned__body">{msg.body}</span>
              {/if}
            </li>
          {/each}
        </ul>
        {#if extraPinned > 0}
          <span class="talk-pinned__more">
            {extraPinned === 1
              ? t('ficha.pinned_more_one', locale)
              : t('ficha.pinned_more', locale, { n: extraPinned })}
          </span>
        {/if}
      </div>
    {/if}

    <ul class="talk" role="list">
      {#if hasTeam && teamThread}
        <li>
          {#if onboard}
            <button
              type="button"
              class="talk__row"
              data-testid="ficha-talk-board"
              title={teamGuarantee}
              onclick={() => onboard()}
            >
              {@render teamContent()}
            </button>
          {:else if boardHref}
            <a class="talk__row" href={boardHref} data-testid="ficha-talk-board" title={teamGuarantee}>
              {@render teamContent()}
            </a>
          {/if}
          {#if inlineCompose && view?.bolo}
            <form class="talk__quick" onsubmit={submitQuick} data-testid="ficha-talk-quick">
              <textarea
                rows="1"
                maxlength={MESSAGE_MAX}
                placeholder={t('thread.team_placeholder', locale)}
                aria-label={t('thread.team_placeholder', locale)}
                enterkeyhint={isTouch ? 'enter' : 'send'}
                bind:value={draft}
                onkeydown={onQuickKey}
              ></textarea>
              <button
                type="submit"
                class="btn--primary talk__quick-send"
                aria-label={t('thread.group_send', locale)}
                title={t('thread.group_send', locale)}
                aria-busy={$quickSend.isPending || undefined}
                disabled={!draft.trim() || $quickSend.isPending}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"
                  ><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg
                >
              </button>
            </form>
          {/if}
        </li>
      {/if}
      {#if conversation}
        <li>
          {#if onvenue}
            <button type="button" class="talk__row" data-testid="ficha-talk-conversation" onclick={() => onvenue()}>
              {@render venueContent(conversation.name)}
            </button>
          {:else}
            <a class="talk__row" href={conversation.href} data-testid="ficha-talk-conversation">
              {@render venueContent(conversation.name)}
            </a>
          {/if}
        </li>
      {/if}
    </ul>
  </div>
{/if}

<style>
  @layer components {
    .talk-wrap {
      display: grid;
      gap: var(--space-s);
    }
    .talk-pinned {
      display: grid;
      gap: var(--space-2xs);
      padding: var(--space-s) var(--space-m);
      border: var(--divider-light);
      border-radius: var(--radius-l);
      background: var(--bg-light);
    }
    .talk-pinned__list {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .talk-pinned__btn {
      appearance: none;
      display: block;
      inline-size: 100%;
      min-block-size: var(--touch-target);
      padding-block: var(--space-xs);
      padding-inline: 0;
      border: 0;
      background: none;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .talk-pinned__body {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      font-size: var(--text-s);
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .talk-pinned__more {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .talk {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .talk > li + li {
      border-block-start: var(--divider-light);
    }
    .talk__row {
      appearance: none;
      display: flex;
      align-items: center;
      gap: var(--space-s);
      inline-size: calc(100% + 2 * var(--space-xs));
      margin-inline: calc(-1 * var(--space-xs));
      min-block-size: var(--touch-target);
      padding: var(--space-xs);
      border: 0;
      border-radius: var(--radius-l);
      background: transparent;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      text-decoration: none;
      cursor: pointer;
      transition: background var(--transition);
    }
    @media (hover: hover) {
      .talk__row:hover {
        background: var(--bg-box);
        text-decoration: none;
      }
    }
    .talk__body {
      display: grid;
      flex: 1;
      gap: 0.1rem;
      min-inline-size: 0;
    }
    .talk__top,
    .talk__bottom {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .talk__title {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
      font-weight: 500;
      color: var(--heading-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .talk__title > span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .talk__lock {
      flex: none;
      inline-size: 0.75rem;
      block-size: 0.75rem;
      color: var(--text-faint);
    }
    .talk__when {
      flex: none;
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      color: var(--text-faint);
    }
    .talk__preview {
      flex: 1;
      min-inline-size: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .talk__preview--empty {
      white-space: normal;
      overflow-wrap: anywhere;
      color: var(--text-faint);
    }
    .talk__badge {
      display: inline-grid;
      flex: none;
      place-items: center;
      min-inline-size: 1.2rem;
      block-size: 1.2rem;
      padding-inline: var(--space-2xs);
      border-radius: var(--radius-circle);
      /* Unread is new, not hurry (rule 20): the one amber stays the claim's. */
      background: var(--signal-new);
      color: var(--signal-new-ink);
      font-size: var(--text-xs);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .talk__bubble-ico {
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: var(--chat-mono);
      block-size: var(--chat-mono);
      border-radius: var(--radius-m);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-box);
      color: var(--heading-color);
    }
    .talk__avatars {
      --avatar-paper: var(--bg-ultra-light);
    }
    .talk__quick {
      display: flex;
      align-items: flex-end;
      gap: var(--space-xs);
      margin-block-start: var(--space-s);
    }
    .talk__quick textarea {
      flex: 1;
      min-inline-size: 0;
      min-block-size: var(--control-size-m);
      /* Centre one line on the send arrow and keep that inset as the reply grows. */
      max-block-size: calc(var(--control-size-m) + 3lh);
      padding-block: max(0px, calc((var(--control-size-m) - 1lh) / 2 - var(--line-hairline)));
      padding-inline: var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: calc(var(--control-size-m) / 2);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font-family: inherit;
      font-size: var(--text-s);
      line-height: 1.4;
      field-sizing: content;
      resize: none;
    }
    @media (max-width: 47.999rem) {
      .talk__quick textarea {
        font-size: max(var(--text-s), var(--text-field-min));
      }
    }
    .talk__quick textarea:focus {
      outline: none;
      box-shadow: none;
      border-color: var(--heading-color);
    }
    .talk__quick-send {
      flex: none;
      inline-size: var(--control-size-m);
      block-size: var(--control-size-m);
      padding: 0;
      border-radius: var(--radius-circle);
    }
    .talk__quick-send svg {
      inline-size: 55%;
      block-size: 55%;
    }
    .talk__quick-send:disabled {
      opacity: 0.35;
    }
  }
</style>
