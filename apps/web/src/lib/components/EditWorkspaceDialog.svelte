<script lang="ts">
  /**
   * Edit-space dialog (ADR-062) — the masthead edit button and Settings →
   * Compañías open this. Editorial live-preview banner on top (`ShowBanner`),
   * then Name + Home base + Color + Description, and collapsible Web Address.
   * PATCHed via update_workspace (owner/admin only). Seeds from the workspace
   * on open; on success invalidates ['workspaces'] so every company mark,
   * masthead and settings row repaints in place.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { ApiError, fetchJSON, mutateJSON } from '$lib/api';
  import Button from '$lib/components/Button.svelte';
  import Textarea from './Textarea.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Input from '$lib/components/Input.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import AccentSwatchPicker from '$lib/components/create/AccentSwatchPicker.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import type { NavWorkspace } from '$lib/nav';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    open?: boolean;
    workspace: NavWorkspace | null;
  }

  let { open = $bindable(false), workspace }: Props = $props();

  const queryClient = useQueryClient();
  const locale = appLocale();

  let name = $state('');
  let kind = $state<'personal' | 'team'>('team');
  let accent = $state<string | null>(null); // null = auto (hash of slug)
  let city = $state('');
  let description = $state('');
  let addressOpen = $state(false);

  // Seed the form from the workspace each time the dialog transitions to open.
  // Plain latch (not $state) so writing it can't re-trigger the effect.
  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen && workspace) {
      name = workspace.name ?? '';
      kind = workspace.kind ?? 'team';
      accent = workspace.accent ?? null;
      city = workspace.city ?? '';
      description = workspace.description ?? '';
      aliasInput = '';
      aliasError = undefined;
      addressOpen = false;
    }
    wasOpen = open;
  });

  let autoAccentSlug = $derived(workspace?.slug || name.trim() || 'workspace');
  let previewAccent = $derived(accentVarFor({ slug: autoAccentSlug, accent }));
  let previewName = $derived(spaceName(name.trim() || workspace?.name || '…'));

  function close() {
    open = false;
  }

  const save = createMutation({
    mutationFn: async () => {
      if (!workspace) throw new Error('No workspace');
      // Full state for the fields this dialog manages: '' / null clear.
      const body = {
        name: name.trim(),
        description: description.trim(),
        accent,
        city: city.trim(),
      };
      const res = await mutateJSON<{ workspace: { id: string; slug: string } }>(
        'PATCH',
        `/api/workspaces/${workspace.id}`,
        body,
      );
      if (!res?.workspace) throw new Error('Empty response');
      if (kind !== workspace.kind) {
        await mutateJSON('PATCH', `/api/workspaces/${workspace.id}/kind`, { kind });
      }
      return res.workspace;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
      addToast({ tone: 'success', message: t('workspace.updated', locale) });
      close();
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message:
          err instanceof ApiError && err.status === 403
            ? t('workspace.no_permission', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    },
  });

  /** The name's own word, under the field (ADR-139 p7); the native
      `required` covers the empty ones, this the blank ones. */
  let nameError = $state<string | undefined>();
  $effect(() => {
    void name;
    nameError = undefined;
  });
  let formEl: HTMLFormElement | undefined = $state();

  /** Runs from the form's submit, after the native constraints passed. */
  function submit(event?: Event) {
    event?.preventDefault();
    if (!name.trim()) {
      nameError = t('project.name_empty', locale);
      return;
    }
    // ONE save (ADR-139 p7): a typed web address is requested by «Guardar»
    // with the rest, not by a button of its own inside the dialog. A refused
    // address says why under its field and nothing else is written.
    if (aliasInput.trim()) {
      $requestAlias.mutate(undefined, { onSuccess: () => $save.mutate() });
      return;
    }
    $save.mutate();
  }

  // ── Web address (ADR-067) ─────────────────────────────────────────────
  type AliasRequest = {
    id: string;
    workspace_id: string;
    alias: string;
    status: string;
  };

  let aliasInput = $state('');
  let aliasError = $state<string | undefined>();
  $effect(() => {
    void aliasInput;
    aliasError = undefined;
  });

  const pendingOptions = ownedStore(() => ({
    queryKey: ['alias-requests', 'pending', workspace?.id] as const,
    enabled: open && !!workspace,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: AliasRequest[] }>(
        '/api/workspaces/alias-requests?status=pending',
        signal,
      ),
  }));
  const pendingQuery = createQuery(pendingOptions);
  let pendingAlias = $derived(
    ($pendingQuery.data?.items ?? []).find((r) => r.workspace_id === workspace?.id)?.alias ??
      null,
  );
  $effect(() => {
    if (pendingAlias || aliasError) addressOpen = true;
  });

  const requestAlias = createMutation({
    mutationFn: async () => {
      if (!workspace) throw new Error('No workspace');
      const res = await mutateJSON<{ request: AliasRequest }>(
        'POST',
        '/api/workspaces/alias-requests',
        { workspace_id: workspace.id, alias: aliasInput.trim().toLowerCase() },
      );
      if (!res?.request) throw new Error('Empty response');
      return res.request;
    },
    onSuccess: async () => {
      aliasInput = '';
      await queryClient.invalidateQueries({ queryKey: ['alias-requests'] });
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError && err.status === 409
          ? t('workspace.alias_taken', locale)
          : err instanceof ApiError && err.status === 400
            ? t('workspace.alias_invalid', locale)
            : err instanceof ApiError && err.status === 403
              ? t('workspace.alias_forbidden', locale)
              : err instanceof Error
                ? err.message
                : t('perf.unexpected', locale);
      aliasError = msg;
    },
  });

  let isDirty = $derived(
    open &&
      workspace !== null &&
      (name.trim() !== (workspace.name ?? '').trim() ||
        kind !== workspace.kind ||
        city.trim() !== (workspace.city ?? '').trim() ||
        description.trim() !== (workspace.description ?? '').trim() ||
        accent !== (workspace.accent ?? null) ||
        aliasInput.trim().length > 0),
  );
</script>

<Dialog bind:open title={t('workspace.edit_title', locale)} size="m" dirty={isDirty}>
  <form class="ews__form" bind:this={formEl} onsubmit={submit}>
    <div class="ews__stage" aria-hidden="true">
      <ShowBanner variant="card" accent={previewAccent} seed={autoAccentSlug}>
        <div class="ews__preview">
          <span class="ews__preview-bar" style={`--c: ${previewAccent}`}></span>
          <div class="ews__preview-words">
            <span class="ews__preview-name">{previewName}</span>
            {#if city.trim()}
              <span class="ews__preview-city">{city.trim()}</span>
            {/if}
          </div>
        </div>
      </ShowBanner>
    </div>

    <Input
      label={t('conversations.col_name', locale)}
      name="space-name"
      stack
      bind:value={name}
      error={nameError}
      required
      autocomplete="off"
      disabled={$save.isPending}
    />

    <div class="ews__kind">
      <div class="ews__kind-head">
        <span class="ews__kind-label">{t('settings.ws_kind_label', locale)}</span>
        <Segmented
          ariaLabel={t('settings.ws_kind_label', locale)}
          value={kind}
          disabled={$save.isPending}
          options={[
            { value: 'team' as const, label: t('settings.ws_kind_team', locale) },
            { value: 'personal' as const, label: t('settings.ws_kind_personal', locale) },
          ]}
          onchange={(next) => (kind = next)}
        />
      </div>
      <p class="ews__kind-hint">{t('settings.ws_kind_hint', locale)}</p>
    </div>

    <Input
      label={t('workspace.home_base', locale)}
      name="space-city"
      bind:value={city}
      placeholder={t('workspace.home_base_ph', locale)}
      autocomplete="off"
      disabled={$save.isPending}
    />

    <AccentSwatchPicker bind:accent autoSlug={autoAccentSlug} label={t('workspace.color', locale)} disabled={$save.isPending} />

    <Textarea
      label={t('project.description', locale)}
      bind:value={description}
      maxlength={280}
      counter
      rows={3}
      placeholder={t('workspace.description_ph', locale)}
      disabled={$save.isPending}
    />

    <details class="ews__fold" bind:open={addressOpen}>
      <summary class="ews__fold-head">
        <span class="ews__fold-title">{t('workspace.web_address', locale)}</span>
        <span class="ews__fold-meta">/app/{workspace?.alias ?? workspace?.slug ?? ''}</span>
      </summary>
      <div class="ews__fold-body">
        <p class="ews__address-current">
          <span class="ews__address-url">/app/{workspace?.slug}</span>
          {#if workspace?.alias}
            <span class="ews__address-alias">{t('workspace.alias_current', locale, { alias: workspace.alias })}</span>
          {/if}
        </p>
        {#if pendingAlias}
          <p class="ews__address-pending">{t('workspace.alias_pending', locale, { alias: pendingAlias })}</p>
        {:else}
          <div class="ews__address-claim">
            <Input
              label={t('workspace.alias_request_label', locale)}
              name="space-alias"
              bind:value={aliasInput}
              placeholder={t('workspace.alias_ph', locale)}
              helper={t('workspace.alias_help', locale)}
              error={aliasError}
              autocomplete="off"
              disabled={$requestAlias.isPending}
            />
          </div>
        {/if}
      </div>
    </details>

    <button type="submit" hidden aria-hidden="true"></button>
  </form>

  {#snippet actions()}
    <Button variant="quiet" disabled={$save.isPending} onclick={close}>{t('create.cancel', locale)}</Button>
    <Button loading={$save.isPending || $requestAlias.isPending} onclick={() => formEl?.requestSubmit()}>{t('ui.save', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .ews__form {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }

    .ews__stage {
      border-radius: var(--radius-l);
      overflow: hidden;
      border: var(--line-hairline) solid var(--border-color-light);
    }
    .ews__kind {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .ews__kind-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
    }
    .ews__kind-label {
      font-size: var(--text-s);
      font-weight: 500;
      color: var(--text-color);
    }
    .ews__kind-hint {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .ews__stage :global(.show-banner--card) {
      min-block-size: 5rem;
      align-content: center;
      border-block-end: 0;
    }

    .ews__preview {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      padding-inline-end: 26%;
    }
    .ews__preview-bar {
      inline-size: var(--dot-s);
      block-size: 2.25rem;
      border-radius: var(--radius-xs);
      background: oklch(from var(--c, var(--accent-1)) var(--mark-enamel-mid) c h);
      flex: none;
    }
    .ews__preview-words {
      flex: 1 1 0;
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .ews__preview-name {
      font-size: var(--text-l);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
      color: var(--heading-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ews__preview-city {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ews__fold {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      padding-block-start: var(--space-s);
    }
    .ews__fold-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      min-block-size: max(var(--control-size-m), var(--touch-target));
      cursor: pointer;
      list-style: none;
      user-select: none;
      border-radius: var(--radius-s);
    }
    .ews__fold-head::-webkit-details-marker {
      display: none;
    }
    .ews__fold-head:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }
    .ews__fold-title {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
    }
    .ews__fold-meta {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ews__fold-meta::after {
      content: '›';
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 1em;
      block-size: 1em;
      font-family: var(--font-sans);
      font-size: var(--text-m);
      line-height: 1;
      transition: transform var(--transition);
      flex: none;
    }
    .ews__fold[open] .ews__fold-meta::after {
      transform: rotate(90deg);
    }
    .ews__fold-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding-block-start: var(--space-xs);
    }

    .ews__address-current {
      flex-wrap: wrap;
      padding: var(--space-s);
      border-radius: var(--radius-m);
      background: var(--bg-light);
      overflow-wrap: anywhere;
      display: flex;
      align-items: baseline;
      gap: var(--space-m);
      margin: 0;
    }

    .ews__address-url {
      font-weight: 500;
      font-size: var(--text-s);
      color: var(--text-color);
    }

    .ews__address-alias,
    .ews__address-pending {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    .ews__address-pending {
      margin: 0;
    }

    .ews__address-claim {
      flex-wrap: wrap;
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }

    .ews__address-claim :global(.field) {
      flex: 1;
    }
  }
</style>
