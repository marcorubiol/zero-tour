<script lang="ts">
  /**
   * TeamRoomsList (ADR-351 P3): salas permanentes de la vista Equipo en
   * Conversaciones — «Compañía y círculos» (hilo general + círculos abiertos/
   * cerrados + botón Nuevo círculo) y «Por espectáculo» (hilo de equipo de
   * cada espectáculo activo).
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { t, type Locale } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';
  import { writesSpaceIn } from '$lib/workspace-role';
  import type { NavWorkspace } from '$lib/nav';
  import { THREAD_REFRESH_MS, type WorkspaceRoom } from '$lib/threads';
  import Button from '$lib/components/Button.svelte';
  import Checkbox from '$lib/components/Checkbox.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Input from '$lib/components/Input.svelte';
  import Select from '$lib/components/Select.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import { addToast } from '$lib/components/Toast.svelte';

  interface Props {
    filters: { projectIds: string[]; workspaceIds: string[]; enabled: boolean };
    workspaces: readonly NavWorkspace[];
    locale: Locale;
    activeRoom: string | null;
    onopenroom: (room: WorkspaceRoom) => void;
  }

  let { filters, workspaces, locale, activeRoom, onopenroom }: Props = $props();

  const queryClient = useQueryClient();

  let roomsUrl = $derived.by(() => {
    const qs = new URLSearchParams();
    if (filters.workspaceIds.length > 0) qs.set('workspace_ids', filters.workspaceIds.join(','));
    if (filters.projectIds.length > 0) qs.set('project_ids', filters.projectIds.join(','));
    const s = qs.toString();
    return `/api/rooms${s ? `?${s}` : ''}`;
  });

  const roomsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['workspace-rooms', filters.workspaceIds, filters.projectIds] as const,
      enabled: filters.enabled,
      refetchInterval: THREAD_REFRESH_MS,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ me: string; rooms: WorkspaceRoom[]; authors: Record<string, string> }>(
          roomsUrl,
          signal,
        ),
    })),
  );

  let me = $derived($roomsQuery.data?.me ?? '');
  let authors = $derived($roomsQuery.data?.authors ?? {});
  let rooms = $derived($roomsQuery.data?.rooms ?? []);
  let companyRooms = $derived(rooms.filter((r) => r.anchor_kind === 'workspace' || r.anchor_kind === 'circle'));
  let projectRooms = $derived(rooms.filter((r) => r.anchor_kind === 'project'));

  // Solo miembros internos (`owner`, `admin`, `member`) en espacios de compañía pueden crear círculos.
  let writableSpaces = $derived(workspaces.filter((w) => w.kind === 'team' && writesSpaceIn(w)));

  function roomExcerpt(room: WorkspaceRoom): { lead: string; body: string } | null {
    const msg = room.last_message;
    if (!msg) return null;
    const body = msg.body.replace(/\s+/g, ' ').trim();
    if (!body) return null;
    const lead =
      msg.author_id && msg.author_id === me
        ? t('threads.you', locale)
        : msg.author_id && authors[msg.author_id]
          ? authors[msg.author_id].split(/\s+/)[0]
          : '';
    return { lead, body };
  }

  // ── Nuevo círculo ────────────────────────────────────────────────────────
  let createOpen = $state(false);
  let newWorkspaceId = $state('');
  let newName = $state('');
  let newDescription = $state('');
  let newVisibility = $state<'open' | 'closed'>('open');
  let newMemberIds = $state<string[]>([]);

  type WorkspaceMember = { user_id: string; display_name: string; role: string };
  const membersQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['workspace-members', newWorkspaceId || null] as const,
      enabled: createOpen && newVisibility === 'closed' && Boolean(newWorkspaceId),
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: WorkspaceMember[] }>(`/api/workspaces/${newWorkspaceId}/members`, signal).catch(() => ({
          items: [],
        })),
    })),
  );
  let memberChoices = $derived(($membersQuery.data?.items ?? []).filter((m) => m.user_id !== me));

  function toggleNewMember(uid: string) {
    newMemberIds = newMemberIds.includes(uid)
      ? newMemberIds.filter((id) => id !== uid)
      : [...newMemberIds, uid];
  }

  function openCreate() {
    newWorkspaceId =
      writableSpaces.find((w) => filters.workspaceIds.includes(w.id))?.id ?? writableSpaces[0]?.id ?? '';
    newName = '';
    newDescription = '';
    newVisibility = 'open';
    newMemberIds = [];
    createOpen = true;
  }

  const createCircle = createMutation({
    mutationFn: async () => {
      const res = await mutateJSON<{ circle: { id: string } }>('POST', '/api/circles', {
        workspace_id: newWorkspaceId,
        name: newName.trim(),
        visibility: newVisibility,
        member_ids: newVisibility === 'closed' && newMemberIds.length > 0 ? newMemberIds : undefined,
        description: newDescription.trim() || null,
      });
      return res?.circle ?? null;
    },
    onSuccess: async (circle) => {
      createOpen = false;
      await queryClient.invalidateQueries({ queryKey: ['workspace-rooms'] });
      addToast({ tone: 'success', message: t('rooms.circle_created', locale) });
      if (circle?.id) {
        const ws = workspaces.find((w) => w.id === newWorkspaceId);
        onopenroom({
          anchor_kind: 'circle',
          anchor_id: circle.id,
          workspace_id: newWorkspaceId,
          workspace_slug: ws?.slug ?? '',
          workspace_name: ws?.name ?? '',
          project_id: null,
          title: newName.trim(),
          visibility: newVisibility,
          has_external: false,
          member_count: 1,
          thread_id: null,
          message_count: 0,
          unread_count: 0,
          last_message_at: null,
          last_message: null,
        });
      }
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  function roomKey(r: Pick<WorkspaceRoom, 'anchor_kind' | 'anchor_id'>): string {
    return `${r.anchor_kind}/${r.anchor_id}`;
  }
</script>

{#if companyRooms.length > 0 || projectRooms.length > 0 || writableSpaces.length > 0}
  <div class="team-rooms">
    <section class="team-rooms__section">
      <div class="team-rooms__head">
        <span class="team-rooms__label">{t('rooms.company_and_circles', locale)}</span>
        {#if writableSpaces.length > 0}
          <button type="button" class="team-rooms__add" onclick={openCreate}>
            + {t('rooms.new_circle', locale)}
          </button>
        {/if}
      </div>

      {#if companyRooms.length > 0}
        <ul class="team-rooms__list">
          {#each companyRooms as room (roomKey(room))}
            {@const active = activeRoom === roomKey(room)}
            {@const excerpt = roomExcerpt(room)}
            <li>
              <button
                type="button"
                class="team-rooms__row"
                class:is-active={active}
                onclick={() => onopenroom(room)}
              >
                <span class="team-rooms__body">
                  <span class="team-rooms__main">
                    <span class="team-rooms__title">
                      {room.anchor_kind === 'workspace'
                        ? t('rooms.general_name', locale, { space: spaceName(room.workspace_name) })
                        : room.title}
                    </span>
                    {#if room.anchor_kind === 'circle' && room.visibility === 'closed'}
                      <span class="team-rooms__pill is-closed">{t('rooms.circle_closed_badge', locale)}</span>
                    {/if}
                    {#if room.has_external}
                      <span class="team-rooms__pill is-external">{t('rooms.circle_external_badge', locale)}</span>
                    {/if}
                  </span>
                  {#if excerpt}
                    <span class="team-rooms__excerpt">
                      {#if excerpt.lead}<span class="team-rooms__lead">{excerpt.lead}:</span> {/if}{excerpt.body}
                    </span>
                  {/if}
                </span>
                <span class="team-rooms__meta">
                  {t(room.member_count === 1 ? 'rooms.member_count_one' : 'rooms.member_count', locale, { n: room.member_count })}
                  {#if room.unread_count > 0}
                    <span class="team-rooms__unread">{room.unread_count}</span>
                  {/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    {#if projectRooms.length > 0}
      <section class="team-rooms__section">
        <div class="team-rooms__head">
          <span class="team-rooms__label">{t('rooms.by_show', locale)}</span>
        </div>
        <ul class="team-rooms__list">
          {#each projectRooms as room (roomKey(room))}
            {@const active = activeRoom === roomKey(room)}
            {@const excerpt = roomExcerpt(room)}
            <li>
              <button
                type="button"
                class="team-rooms__row"
                class:is-active={active}
                onclick={() => onopenroom(room)}
              >
                <span class="team-rooms__body">
                  <span class="team-rooms__main">
                    <span class="team-rooms__title">{room.title}</span>
                  </span>
                  {#if excerpt}
                    <span class="team-rooms__excerpt">
                      {#if excerpt.lead}<span class="team-rooms__lead">{excerpt.lead}:</span> {/if}{excerpt.body}
                    </span>
                  {/if}
                </span>
                <span class="team-rooms__meta">
                  {t(room.member_count === 1 ? 'rooms.member_count_one' : 'rooms.member_count', locale, { n: room.member_count })}
                  {#if room.unread_count > 0}
                    <span class="team-rooms__unread">{room.unread_count}</span>
                  {/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <div class="team-rooms__head team-rooms__head--bolos">
      <span class="team-rooms__label">{t('rooms.upcoming_bolos', locale)}</span>
    </div>
  </div>
{/if}

<Dialog bind:open={createOpen} size="s" title={t('rooms.new_circle', locale)}>
  <form
    class="circle-form"
    onsubmit={(e) => {
      e.preventDefault();
      if (newName.trim() && newWorkspaceId) $createCircle.mutate();
    }}
  >
    {#if writableSpaces.length > 1}
      <Select
        label={t('workspace.label', locale)}
        bind:value={newWorkspaceId}
        options={writableSpaces.map((w) => ({ value: w.id, label: spaceName(w.name) }))}
        required
      />
    {/if}
    <Input
      label={t('rooms.circle_name', locale)}
      bind:value={newName}
      placeholder={t('rooms.circle_name_ph', locale)}
      maxlength={80}
      required
      autofocus
    />
    <Input
      label={t('rooms.circle_description', locale)}
      bind:value={newDescription}
      placeholder={t('rooms.circle_description_ph', locale)}
      maxlength={280}
    />
    <div class="circle-form__vis">
      <span class="circle-form__vis-label">{t('rooms.circle_visibility', locale)}</span>
      <Segmented
        ariaLabel={t('rooms.circle_visibility', locale)}
        value={newVisibility}
        options={[
          { value: 'open' as const, label: t('rooms.circle_open', locale) },
          { value: 'closed' as const, label: t('rooms.circle_closed', locale) },
        ]}
        onchange={(v) => (newVisibility = v)}
      />
      <p class="circle-form__vis-hint">
        {t(newVisibility === 'closed' ? 'rooms.circle_closed_hint' : 'rooms.circle_open_hint', locale)}
      </p>
    </div>
    {#if newVisibility === 'closed' && memberChoices.length > 0}
      <div class="circle-form__members">
        <span class="circle-form__vis-label">{t('rooms.circle_initial_members', locale)}</span>
        <div class="circle-form__member-list">
          {#each memberChoices as person (person.user_id)}
            <label class="circle-form__member-row">
              <Checkbox
                checked={newMemberIds.includes(person.user_id)}
                onchange={() => toggleNewMember(person.user_id)}
              />
              <span class="circle-form__member-name">{person.display_name}</span>
              <span class="circle-form__member-role">{t(`settings.role_${person.role}`, locale)}</span>
            </label>
          {/each}
        </div>
      </div>
    {/if}
    <button type="submit" hidden aria-hidden="true"></button>
  </form>

  {#snippet actions()}
    <Button variant="quiet" onclick={() => (createOpen = false)}>{t('create.cancel', locale)}</Button>
    <Button
      loading={$createCircle.isPending}
      disabled={!newName.trim() || !newWorkspaceId}
      onclick={() => $createCircle.mutate()}
    >
      {t('rooms.circle_create', locale)}
    </Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .team-rooms {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
      padding-block-end: var(--space-s);
    }
    .team-rooms__section {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .team-rooms__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block-end: var(--space-2xs);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .team-rooms__head--bolos {
      margin-block-start: var(--space-xs);
    }
    .team-rooms__label {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      letter-spacing: var(--tracking-l);
      color: var(--text-faint);
    }
    .team-rooms__add {
      border: 0;
      background: transparent;
      padding: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
    }
    .team-rooms__list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
    }
    .team-rooms__row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      inline-size: 100%;
      padding: var(--space-xs) var(--space-s);
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      text-align: start;
      cursor: pointer;
      color: var(--text-color);
    }
    .team-rooms__row.is-active {
      background: var(--bg-light);
      font-weight: 600;
    }
    @media (hover: hover) {
      .team-rooms__add:hover {
        color: var(--text-color);
      }
      .team-rooms__row:hover {
        background: var(--bg-light);
      }
    }
    .team-rooms__body {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
      flex: 1;
    }
    .team-rooms__main {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
    }
    .team-rooms__title {
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .team-rooms__excerpt {
      font-size: var(--text-xs);
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .team-rooms__lead {
      color: var(--text-color);
      font-weight: 500;
    }
    .team-rooms__pill {
      display: inline-flex;
      align-items: center;
      padding: 0 var(--space-xs);
      min-block-size: 1.15rem;
      border-radius: var(--radius-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      letter-spacing: var(--tracking-l);
      color: var(--text-muted);
    }
    .team-rooms__pill.is-closed {
      border-color: var(--text-color);
      color: var(--text-color);
    }
    .team-rooms__pill.is-external {
      border-color: var(--signal-urgent);
      color: var(--signal-urgent);
    }
    .team-rooms__meta {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-faint);
      flex: none;
    }
    .team-rooms__unread {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: 1.2rem;
      block-size: 1.2rem;
      padding-inline: var(--space-2xs);
      border-radius: var(--radius-m);
      background: var(--signal-new);
      color: var(--signal-new-ink);
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      font-weight: 600;
    }
    .circle-form {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }
    .circle-form__vis {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .circle-form__vis-label {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--text-color);
    }
    .circle-form__vis-hint {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .circle-form__members {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }
    .circle-form__member-list {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      max-block-size: 12rem;
      overflow-y: auto;
    }
    .circle-form__member-row {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      padding-block: var(--space-2xs);
      cursor: pointer;
    }
    .circle-form__member-name {
      flex: 1;
      font-size: var(--text-s);
      color: var(--text-color);
    }
    .circle-form__member-role {
      font-family: var(--font-mono);
      font-size: var(--text-2xs);
      text-transform: uppercase;
      color: var(--text-faint);
    }
  }
</style>
