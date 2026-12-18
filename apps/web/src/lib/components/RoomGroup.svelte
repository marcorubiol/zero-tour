<script lang="ts">
  /**
   * RoomGroup (ADR-351 P3): hilo de una sala de equipo (`workspace`, `circle`
   * o `project`) abierto en el panel de Equipo. Reutiliza `ThreadBlock` y la
   * misma línea de audiencia (`thread_audience`), y permite a quien gestiona
   * un círculo editar sus miembros o archivarlo.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { appLocale, t, type Locale } from '$lib/i18n';
  import { viewerTimeZone } from '$lib/datetime';
  import { addToast } from '$lib/components/Toast.svelte';
  import ThreadBlock from '$lib/components/ThreadBlock.svelte';
  import Button from '$lib/components/Button.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Checkbox from '$lib/components/Checkbox.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import {
    THREAD_REFRESH_MS,
    audienceLine,
    type RoomThreadView,
    type ThreadAudience,
  } from '$lib/threads';

  interface Props {
    anchorKind: 'workspace' | 'circle' | 'project';
    anchorId: string;
    locale?: Locale;
    onclose?: () => void;
    onarchived?: () => void;
  }

  let { anchorKind, anchorId, locale: localeProp, onclose, onarchived }: Props = $props();

  const appLang = appLocale();
  let locale = $derived(localeProp ?? appLang);
  const tz = viewerTimeZone();
  const queryClient = useQueryClient();

  let threadKey = $derived(['room-thread', anchorKind, anchorId] as const);
  const roomQuery = createQuery(
    ownedStore(() => ({
      queryKey: threadKey,
      enabled: Boolean(anchorId),
      staleTime: 0,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<RoomThreadView>(
          `/api/rooms/thread?anchor_kind=${anchorKind}&anchor_id=${anchorId}`,
          signal,
        ),
    })),
  );
  let view = $derived($roomQuery.data ?? null);

  const audienceQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['thread-audience', anchorKind, anchorId, ''] as const,
      enabled: Boolean(anchorId),
      staleTime: 60_000,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<ThreadAudience>(
          `/api/threads/audience?anchor_kind=${anchorKind}&anchor_id=${anchorId}`,
          signal,
        ),
    })),
  );
  let audience = $derived($audienceQuery.data ?? null);
  let externalIds = $derived(
    audience?.reason.kind === 'circle' ? (audience.reason.external_ids ?? []) : [],
  );

  // ── Gestión de miembros de un círculo cerrado/abierto ────────────────────
  let membersOpen = $state(false);
  let selectedMemberIds = $state<string[]>([]);

  type AccessMember = {
    access_kind: 'member' | 'invitation';
    user_id: string | null;
    display_name: string;
    email: string;
    role: string;
    status: string;
  };

  const wsAccessQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['workspace-access-circle-pick', view?.room.workspace_id ?? null] as const,
      enabled: membersOpen && Boolean(view?.room.workspace_id),
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: AccessMember[] }>(
          `/api/workspaces/${view!.room.workspace_id}/access`,
          signal,
        ).catch(() => ({ items: [] })),
    })),
  );

  let workspaceCandidates = $derived.by(() => {
    const fromAccess = ($wsAccessQuery.data?.items ?? [])
      .filter((i) => i.access_kind === 'member' && i.status === 'active' && i.user_id)
      .map((i) => ({ user_id: i.user_id!, name: i.display_name || i.email, role: i.role }));
    if (fromAccess.length > 0) return fromAccess;
    return (audience?.people ?? []).map((p) => ({
      user_id: p.user_id,
      name: p.name || p.user_id,
      role: '',
    }));
  });

  function openMembers() {
    selectedMemberIds = (audience?.people ?? []).map((p) => p.user_id);
    membersOpen = true;
  }

  function toggleMember(uid: string) {
    if (selectedMemberIds.includes(uid)) {
      selectedMemberIds = selectedMemberIds.filter((id) => id !== uid);
    } else {
      selectedMemberIds = [...selectedMemberIds, uid];
    }
  }

  const saveMembers = createMutation({
    mutationFn: async () => {
      await mutateJSON('PUT', `/api/circles/${anchorId}`, { user_ids: selectedMemberIds });
    },
    onSuccess: async () => {
      membersOpen = false;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['thread-audience', anchorKind, anchorId] }),
        queryClient.invalidateQueries({ queryKey: ['workspace-rooms'] }),
      ]);
      addToast({ tone: 'success', message: t('rooms.circle_saved', locale) });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  const archiveCircle = createMutation({
    mutationFn: async () => {
      await mutateJSON('PATCH', `/api/circles/${anchorId}`, { archived: true });
    },
    onSuccess: async () => {
      membersOpen = false;
      await queryClient.invalidateQueries({ queryKey: ['workspace-rooms'] });
      addToast({ tone: 'success', message: t('rooms.circle_archived', locale) });
      onarchived?.();
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: threadKey });
    void queryClient.invalidateQueries({ queryKey: ['workspace-rooms'] });
  }
</script>

<div class="room-group">
  {#if $roomQuery.isPending && !view}
    <div class="room-group__state">
      <EmptyLine text={t('calendar.loading', locale)} />
    </div>
  {:else if $roomQuery.isError || !view}
    <div class="room-group__state">
      <EmptyLine text={t('perf.unexpected', locale)} />
    </div>
  {:else}
    <header class="room-group__head">
      <div class="room-group__title-block">
        <div class="room-group__title-row">
          <h2 class="room-group__title">{view.room.title}</h2>
          {#if anchorKind === 'circle'}
            <span class="room-group__badge" class:is-closed={view.room.visibility === 'closed'}>
              {t(
                view.room.visibility === 'closed'
                  ? 'rooms.circle_closed_badge'
                  : 'rooms.circle_open_badge',
                locale,
              )}
            </span>
          {/if}
          {#if externalIds.length > 0}
            <span class="room-group__badge is-external">
              {t('rooms.circle_external_badge', locale)}
            </span>
          {/if}
        </div>
        {#if view.room.description}
          <p class="room-group__desc">{view.room.description}</p>
        {/if}
        {#if audience}
          <p class="room-group__audience">{audienceLine(audience, locale)}</p>
        {/if}
      </div>
      <div class="room-group__acts">
        {#if anchorKind === 'circle' && view.room.can_manage}
          <Button variant="quiet" size="s" onclick={openMembers}>
            {t('rooms.circle_members_manage', locale)}
          </Button>
        {/if}
        {#if onclose}
          <button type="button" class="block-head__act" aria-keyshortcuts="Escape" onclick={onclose}>
            {t('peek.close', locale)}
          </button>
        {/if}
      </div>
    </header>

    <div class="room-group__body">
      <ThreadBlock
        thread={view.thread}
        {anchorKind}
        {anchorId}
        messages={view.messages}
        authors={view.authors}
        me={view.me}
        newSince={view.thread.thread_id ? (view.reads[view.thread.thread_id] ?? null) : null}
        {tz}
        look="group"
        readsInHead
        {locale}
        onchange={refresh}
      />
    </div>
  {/if}
</div>

<Dialog
  bind:open={membersOpen}
  size="s"
  title={t('rooms.circle_members', locale)}
  description={view?.room.title ?? ''}
>
  <div class="room-members">
    {#each workspaceCandidates as person (person.user_id)}
      <label class="room-members__row">
        <Checkbox
          checked={selectedMemberIds.includes(person.user_id)}
          onchange={() => toggleMember(person.user_id)}
        />
        <span class="room-members__name">{person.name}</span>
        {#if person.role}
          <span class="room-members__role">{t(`settings.role_${person.role}`, locale)}</span>
        {/if}
      </label>
    {/each}
  </div>

  {#snippet actions()}
    <Button
      variant="quiet"
      tone="warn"
      disabled={$archiveCircle.isPending}
      onclick={() => $archiveCircle.mutate()}
    >
      {t('rooms.circle_archive', locale)}
    </Button>
    <Button variant="quiet" onclick={() => (membersOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button
      loading={$saveMembers.isPending}
      disabled={view?.room.visibility === 'closed' && selectedMemberIds.length === 0}
      onclick={() => $saveMembers.mutate()}
    >
      {t('ui.save', locale)}
    </Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .room-group {
      display: flex;
      flex-direction: column;
      block-size: 100%;
      min-block-size: 0;
    }
    .room-group__state {
      padding: var(--space-l);
    }
    .room-group__head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--space-m);
      padding: var(--space-m) var(--space-m) var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .room-group__title-block {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .room-group__title-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
    .room-group__title {
      margin: 0;
      font-size: var(--text-m);
      font-weight: 600;
      color: var(--text-color);
      letter-spacing: var(--heading-letter-spacing);
    }
    .room-group__badge {
      display: inline-flex;
      align-items: center;
      padding: 0 var(--space-xs);
      min-block-size: 1.25rem;
      border-radius: var(--radius-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      letter-spacing: var(--tracking-l);
      color: var(--text-muted);
    }
    .room-group__badge.is-closed {
      border-color: var(--text-color);
      color: var(--text-color);
    }
    .room-group__badge.is-external {
      border-color: var(--signal-urgent);
      color: var(--signal-urgent);
    }
    .room-group__desc {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .room-group__audience {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
    .room-group__acts {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      flex: none;
    }
    .room-group__body {
      flex: 1;
      min-block-size: 0;
      overflow-y: auto;
      padding: var(--space-s) var(--space-m) var(--space-m);
    }
    .room-members {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      max-block-size: 20rem;
      overflow-y: auto;
    }
    .room-members__row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding-block: var(--space-2xs);
      cursor: pointer;
    }
    .room-members__name {
      flex: 1;
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .room-members__role {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      color: var(--text-faint);
    }
  }
</style>
