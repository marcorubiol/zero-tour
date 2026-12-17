<script lang="ts">
  /**
   * Edit-project dialog (ADR-081) — the single, one-click project editor opened
   * directly from the show's mark in the header. Editorial live-preview banner
   * on top (`ShowBanner` + `IdentityMark`), then Name (auto-focused), Icon +
   * Color pickers with soft color-clash feedback, Description, and collapsible
   * Monogram and Preparation sections.
   *
   * PATCHed via update_project (Coordinació or Direcció on the show, or the
   * space's owner/admin; ADR-334). Seeds from the project on open; on success
   * invalidates projects, preparation, performance and date feeds so every
   * mark and banner across the app repaints in place.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ApiError, mutateJSON, uploadBlob } from '$lib/api';
  import Button from '$lib/components/Button.svelte';
  import Textarea from './Textarea.svelte';
  import Dialog from '$lib/components/Dialog.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import Switch from '$lib/components/Switch.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import { shrinkImage } from '$lib/image-shrink';
  import {
    isProjectMarkMode,
    resolveProjectMarkStyle,
    type ProjectMarkMode,
    type ProjectMarkStyle,
  } from '$lib/project-icon';
  import { projectPreparationQueryOptions } from '$lib/nav-queries';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { invalidatePerformanceFeeds } from '$lib/plan-create';
  import { invalidateDateFeeds } from '$lib/date';
  import {
    MANUAL_NAME_MAX,
    PREPARATION_MAX,
    addManualThing,
    isManualThing,
    moveThing,
    preparationPatch,
    readPreparation,
    removeManualThing,
    renameManualThing,
    setThingDays,
    thingDays,
    type Preparation,
    type PreparationThing,
  } from '$lib/preparation';
  import Input from '$lib/components/Input.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import AccentSwatchPicker from '$lib/components/create/AccentSwatchPicker.svelte';
  import ProjectIconPicker from '$lib/components/create/ProjectIconPicker.svelte';
  import { accentHue, accentVarFor, hueDistance } from '$lib/utils/accent';
  import { appLocale, t } from '$lib/i18n';
  import { MONOGRAM_MAX, markText, type EditableProject, type IdentitySibling } from '$lib/utils/identity';

  interface Props {
    open?: boolean;
    project: EditableProject | null;
    /** Other projects in scope — for the monogram + colour collision warnings. */
    siblings?: IdentitySibling[];
  }

  let { open = $bindable(false), project, siblings = [] }: Props = $props();

  const queryClient = useQueryClient();
  const locale = appLocale();

  let name = $state('');
  let accent = $state<string | null>(null); // null = auto (hash of slug)
  let icon = $state<string | null>(null); // null = auto (hash of slug/name)
  let markMode = $state<ProjectMarkMode>('icon');
  let markUrl = $state<string | null>(null);
  let markStyle = $state<ProjectMarkStyle>('original');
  let initials = $state('');
  let description = $state('');
  let logoFileInput = $state<HTMLInputElement | null>(null);
  const LOGO_BOX = { maxWidth: 256, maxHeight: 256, maxBytes: 100_000, type: 'image/png' as const };
  // «Qué preparamos para una función» (ADR-221): the project's list, from the
  // projects already read; sent only if it was changed here.
  const preparationQuery = createQuery(ownedStore(() => ({ ...projectPreparationQueryOptions(project?.id), enabled: open && Boolean(project?.id) })));
  let prep = $state<Preparation>(readPreparation(null));
  let prepSeed = '';
  /** The list is seeded once per open, when the project's own list arrives:
      until then the controls are off and nothing of it is sent, so a default
      shown too early can never overwrite what is saved. */
  let prepReady = $state(false);
  // The whole list, days included (`undefined` default and `null` never differ: JSON drops the first).
  const prepKey = (l: Preparation) => JSON.stringify(l.map((x) => ({ ...x, days: x.days === undefined ? 'default' : x.days })));
  let newThing = $state('');
  const thingName = (x: PreparationThing): string => (isManualThing(x) ? x.name : t(THING_LABEL[x.id], locale));
  function addThing() {
    prep = addManualThing(prep, newThing);
    newThing = '';
  }
  let prepChanged = $derived(prepKey(prep) !== prepSeed);
  let activePrepCount = $derived(prep.filter((x) => x.on).length);
  const THING_LABEL = {
    status: 'prep.thing_status',
    hours: 'prep.thing_hours',
    team: 'prep.thing_team',
    sheet: 'prep.thing_sheet',
  } as const;

  const markModeOptions = $derived([
    { value: 'icon' as ProjectMarkMode, label: t('project.icon', locale) },
    { value: 'monogram' as ProjectMarkMode, label: t('project.monogram', locale) },
    { value: 'logo' as ProjectMarkMode, label: t('project.mark_logo', locale) },
  ]);
  const markStyleOptions = $derived([
    { value: 'original' as ProjectMarkStyle, label: t('project.mark_style_original', locale) },
    { value: 'silhouette' as ProjectMarkStyle, label: t('project.mark_style_silhouette', locale) },
  ]);

  // Seed once per open transition (plain latch — writing it can't re-trigger).
  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen && project) {
      name = project.name ?? '';
      accent = project.accent ?? null;
      icon = project.icon ?? null;
      markMode = isProjectMarkMode(project.mark_mode) ? project.mark_mode : 'icon';
      markUrl = project.mark_url ?? null;
      markStyle = resolveProjectMarkStyle(project.mark_style);
      initials = project.initials ?? '';
      description = project.description ?? '';
      prepReady = false;
    }
    wasOpen = open;
  });
  $effect(() => {
    if (open && project && !prepReady && $preparationQuery.isSuccess && $preparationQuery.data.project.id === project.id) {
      prep = readPreparation($preparationQuery.data.project.preparation);
      prepSeed = prepKey(prep);
      prepReady = true;
    }
  });

  let previewAccent = $derived(accentVarFor({ slug: project?.slug ?? null, accent }));
  let previewSeed = $derived(project?.slug || name.trim() || 'project');
  let previewMonogram = $derived(markText({ initials, name: name || project?.name }));

  // Soft colour warning: the chosen/auto hue is within 25° of a sibling's.
  const COLOR_CLASH_DEG = 25;
  let colorClash = $derived.by((): string | null => {
    if (!project) return null;
    const mine = accentHue({ slug: project.slug, accent });
    for (const s of siblings) {
      if (s.id === project.id) continue;
      if (hueDistance(accentHue({ slug: s.slug, accent: s.accent }), mine) <= COLOR_CLASH_DEG) {
        return s.name ?? t('ui.another_project', locale);
      }
    }
    return null;
  });

  // Collision = exact, case-sensitive match against a sibling's monogram
  // (ADR-081). 'MdM' and 'MDM' do NOT collide. Warn, never block.
  let collision = $derived(
    markMode === 'monogram' &&
      initials.trim().length > 0 &&
      siblings.some((s) => s.id !== project?.id && (s.initials ?? '') === initials.trim()),
  );

  let initialMarkMode = $derived<ProjectMarkMode>(
    isProjectMarkMode(project?.mark_mode) ? project.mark_mode : 'icon',
  );
  let initialMarkStyle = $derived<ProjectMarkStyle>(resolveProjectMarkStyle(project?.mark_style));

  // Dialog's unsaved-changes guard covers non-input pickers (mark mode/style, icon, accent, prep).
  let isDirty = $derived(
    open &&
      project !== null &&
      (name.trim() !== (project.name ?? '').trim() ||
        description.trim() !== (project.description ?? '').trim() ||
        accent !== (project.accent ?? null) ||
        icon !== (project.icon ?? null) ||
        markMode !== initialMarkMode ||
        markStyle !== initialMarkStyle ||
        initials.trim() !== (project.initials ?? '').trim() ||
        (prepReady && prepChanged)),
  );

  function close() {
    open = false;
  }

  async function invalidateShowFeeds() {
    await queryClient.invalidateQueries({ queryKey: ['projects'] });
    await queryClient.invalidateQueries({ queryKey: ['project-preparation'] });
    if (project) await queryClient.invalidateQueries({ queryKey: ['project', project.slug] });
    await invalidatePerformanceFeeds(queryClient);
    invalidateDateFeeds(queryClient);
  }

  const uploadLogo = createMutation({
    mutationFn: async (file: File) => {
      if (!project) throw new Error('No project');
      const blob = await shrinkImage(file, LOGO_BOX);
      return uploadBlob(`/api/projects/${project.id}/mark`, blob) as Promise<{ mark_url: string }>;
    },
    onSuccess: async (res) => {
      markUrl = res.mark_url ?? null;
      if (markUrl) markMode = 'logo';
      await invalidateShowFeeds();
    },
    onError: (err) => {
      const code = err instanceof ApiError ? String(err.body?.error ?? '') : '';
      const known = code && t(`media.err_${code}`, locale) !== `media.err_${code}` ? t(`media.err_${code}`, locale) : '';
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: known || (err instanceof Error ? err.message : t('perf.unexpected', locale)),
      });
    },
  });

  const removeLogo = createMutation({
    mutationFn: async () => {
      if (!project) throw new Error('No project');
      return mutateJSON<{ mark_url: null }>('DELETE', `/api/projects/${project.id}/mark`);
    },
    onSuccess: async () => {
      markUrl = null;
      await invalidateShowFeeds();
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: err instanceof Error ? err.message : t('perf.unexpected', locale),
      });
    },
  });

  function onLogoPicked(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (file) $uploadLogo.mutate(file);
    input.value = '';
  }

  const save = createMutation({
    mutationFn: async () => {
      if (!project) throw new Error('No project');
      // Full state for the fields this dialog manages: '' / null clear.
      const effectiveMode: ProjectMarkMode = markMode === 'logo' && !markUrl ? 'icon' : markMode;
      const body = {
        name: name.trim(),
        description: description.trim(),
        accent,
        icon,
        mark_mode: effectiveMode,
        mark_style: markStyle,
        initials: initials.trim(),
        ...(prepReady && prepChanged ? { preparation: preparationPatch(prep) } : {}),
      };
      const res = await mutateJSON<{ project: { id: string; slug: string } }>(
        'PATCH',
        `/api/projects/${project.id}`,
        body,
      );
      if (!res?.project) throw new Error('Empty response');
      return res.project;
    },
    onSuccess: async () => {
      await invalidateShowFeeds();
      addToast({ tone: 'success', message: t('project.updated', locale) });
      close();
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message:
          err instanceof ApiError && err.status === 403
            ? t('project.no_permission', locale)
            : err instanceof Error
              ? err.message
              : t('perf.unexpected', locale),
      });
    },
  });

  let busy = $derived($save.isPending || $uploadLogo.isPending || $removeLogo.isPending);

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
    $save.mutate();
  }
</script>

<Dialog bind:open title={t('project.edit_title', locale)} size="m" dirty={isDirty}>
  <form class="epj__form" bind:this={formEl} onsubmit={submit}>
    <div class="epj__stage" aria-hidden="true">
      <ShowBanner variant="card" accent={previewAccent} seed={previewSeed}>
        <div class="epj__preview">
          <IdentityMark
            variant="compact"
            accent={previewAccent}
            initials={initials}
            {icon}
            {markMode}
            {markUrl}
            {markStyle}
            slug={project?.slug ?? null}
            name={name || project?.name}
            size="2.75rem"
            decorative
          />
          <div class="epj__preview-words">
            <span class="epj__preview-name">{name.trim() || project?.name || '…'}</span>
            {#if description.trim()}
              <span class="epj__preview-desc">{description.trim()}</span>
            {/if}
          </div>
        </div>
      </ShowBanner>
    </div>

    <Input
      label={t('conversations.col_name', locale)}
      name="project-name"
      bind:value={name}
      error={nameError}
      required
      autocomplete="off"
      disabled={$save.isPending}
    />

    <section class="epj__identity" aria-label={t('project.identity_aria', locale)}>
      <div class="epj__mark">
        <div class="epj__mark-head">
          <span class="eyebrow eyebrow--sub" aria-hidden="true">{t('project.mark', locale)}</span>
        </div>
        <div class="epj__mark-seg">
          <Segmented
            ariaLabel={t('project.mark', locale)}
            options={markModeOptions}
            bind:value={markMode}
            disabled={busy}
            optionTestid={(v) => `project-mark-mode-${v}`}
          />
        </div>

        {#if markMode === 'icon'}
          <ProjectIconPicker
            bind:icon
            autoSeed={previewSeed}
            accent={previewAccent}
            hideLegend
            disabled={busy}
          />
        {:else if markMode === 'monogram'}
          <div class="epj__mark-box">
            <Input
              label={t('project.monogram', locale)}
              name="project-initials"
              bind:value={initials}
              oninput={() => {
                if (initials.length > MONOGRAM_MAX) initials = initials.slice(0, MONOGRAM_MAX);
              }}
              placeholder={previewMonogram || t('project.monogram_ph', locale)}
              autocomplete="off"
              helper={t('project.monogram_help', locale)}
              disabled={busy}
            />
            {#if collision}
              <p class="epj__collision" role="status">
                {t('project.monogram_collision', locale, { initials: initials.trim() })}
              </p>
            {/if}
          </div>
        {:else}
          <div class="epj__mark-box epj__logo-box">
            <div class="epj__logo-row">
              <IdentityMark
                variant="compact"
                accent={previewAccent}
                initials={initials}
                {icon}
                markMode="logo"
                {markUrl}
                {markStyle}
                slug={project?.slug ?? null}
                name={name || project?.name}
                size="2.5rem"
                decorative
              />
              <div class="epj__logo-ctrl">
                <input
                  bind:this={logoFileInput}
                  class="epj__file"
                  type="file"
                  accept="image/png,image/svg+xml,image/webp,image/jpeg"
                  onchange={onLogoPicked}
                />
                <div class="epj__logo-acts">
                  <Button
                    size="s"
                    variant="secondary"
                    loading={$uploadLogo.isPending}
                    disabled={busy}
                    onclick={() => logoFileInput?.click()}
                  >{t(markUrl ? 'project.mark_logo_replace' : 'project.mark_logo_upload', locale)}</Button>
                  {#if markUrl}
                    <Button
                      size="s"
                      variant="quiet"
                      tone="warn"
                      loading={$removeLogo.isPending}
                      disabled={busy}
                      onclick={() => $removeLogo.mutate()}
                    >{t('project.mark_logo_remove', locale)}</Button>
                  {/if}
                </div>
                <p class="epj__logo-hint">{t('project.mark_logo_hint', locale)}</p>
              </div>
            </div>
            {#if markUrl}
              <div class="epj__logo-style">
                <Segmented
                  ariaLabel={t('project.mark_logo', locale)}
                  options={markStyleOptions}
                  bind:value={markStyle}
                  disabled={busy}
                  optionTestid={(v) => `project-mark-style-${v}`}
                />
              </div>
            {/if}
          </div>
        {/if}
      </div>

      <div class="epj__color">
        <AccentSwatchPicker
          bind:accent
          autoSlug={previewSeed}
          label={t('project.color', locale)}
          disabled={busy}
        />
        {#if colorClash}
          <p class="epj__clash" role="status">{t('ui.color_clash', locale, { name: colorClash })}</p>
        {/if}
      </div>
    </section>

    <Textarea
      label={t('project.description', locale)}
      bind:value={description}
      maxlength={280}
      counter
      rows={3}
      placeholder={t('project.description_ph', locale)}
      disabled={busy}
    />

    <details class="epj__fold" data-testid="project-preparation">
      <summary class="epj__fold-head" id="epj-prep-title">
        <span class="epj__fold-title">{t('prep.title', locale)}</span>
        <span class="epj__fold-meta">{prepReady ? `${activePrepCount}/${prep.length}` : '…'}</span>
      </summary>
      <div class="epj__fold-body">
        <p class="epj__help">{t('prep.help', locale)}</p>
        <ul class="epj__things" role="list">
          {#each prep as thing, i (thing.id)}
            <li class="epj__thing" data-thing={thing.id}>
              <span class="epj__thing-name" class:epj__thing-name--off={!thing.on}>
                {#if isManualThing(thing)}
                  <input
                    class="epj__thing-input"
                    value={thing.name}
                    maxlength={MANUAL_NAME_MAX}
                    aria-label={t('prep.rename', locale, { name: thing.name })}
                    disabled={!prepReady || $save.isPending}
                    data-testid={`prep-name-${thing.id}`}
                    onchange={(e) => (prep = renameManualThing(prep, thing.id, e.currentTarget.value))}
                  />
                  <small>{t('prep.by_hand', locale)}</small>
                {:else}
                  {thingName(thing)}
                  <small>{t('prep.by_app', locale)}</small>
                {/if}
              </span>
              {#if thing.id !== 'status'}
                <label class="epj__hurry">
                  <span>{t('prep.hurry', locale)}</span>
                  <input
                    type="number"
                    class="epj__hurry-input"
                    min="0"
                    max="365"
                    inputmode="numeric"
                    value={thingDays(prep, thing.id) ?? ''}
                    placeholder={t('prep.hurry_never', locale)}
                    disabled={!prepReady || $save.isPending}
                    data-testid={`prep-days-${thing.id}`}
                    onchange={(e) => {
                      const raw = e.currentTarget.value.trim();
                      prep = setThingDays(prep, thing.id, raw === '' ? null : Number(raw));
                    }}
                  />
                  <span>{t('prep.hurry_days', locale)}</span>
                </label>
              {/if}
              <span class="epj__thing-acts">
                <button
                  type="button"
                  class="epj__move"
                  aria-label={t('prep.move_up', locale, { name: thingName(thing) })}
                  disabled={!prepReady || i === 0 || $save.isPending}
                  onclick={() => (prep = moveThing(prep, i, i - 1))}>↑</button
                >
                <button
                  type="button"
                  class="epj__move"
                  aria-label={t('prep.move_down', locale, { name: thingName(thing) })}
                  disabled={!prepReady || i === prep.length - 1 || $save.isPending}
                  onclick={() => (prep = moveThing(prep, i, i + 1))}>↓</button
                >
                {#if isManualThing(thing)}
                  <button
                    type="button"
                    class="epj__move"
                    aria-label={t('prep.delete', locale, { name: thing.name })}
                    disabled={!prepReady || $save.isPending}
                    data-testid={`prep-delete-${thing.id}`}
                    onclick={() => (prep = removeManualThing(prep, thing.id))}
                  >
                    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 3.5l9 9m0-9-9 9" /></svg>
                  </button>
                {/if}
                <Switch
                  checked={thing.on}
                  label={t('prep.ask', locale, { name: thingName(thing) })}
                  disabled={!prepReady || $save.isPending}
                  testid={`prep-switch-${thing.id}`}
                  onchange={(next) => (prep = prep.map((x) => (x.id === thing.id ? { ...x, on: next } : x)))}
                />
              </span>
            </li>
          {/each}
        </ul>
        <div class="epj__add">
          <input
            class="epj__thing-input epj__add-input"
            bind:value={newThing}
            maxlength={MANUAL_NAME_MAX}
            placeholder={t('prep.add_ph', locale)}
            aria-label={t('prep.add_ph', locale)}
            disabled={!prepReady || prep.length >= PREPARATION_MAX || $save.isPending}
            data-testid="prep-add-input"
            onkeydown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addThing();
              }
            }}
          />
          <Button
            variant="quiet"
            disabled={!prepReady || !newThing.trim() || prep.length >= PREPARATION_MAX || $save.isPending}
            onclick={addThing}>{t('prep.add', locale)}</Button
          >
        </div>
      </div>
    </details>

    <button type="submit" hidden aria-hidden="true"></button>
  </form>

  {#snippet actions()}
    <Button variant="quiet" disabled={$save.isPending} onclick={close}>{t('create.cancel', locale)}</Button>
    <Button loading={$save.isPending} onclick={() => formEl?.requestSubmit()}>{t('ui.save', locale)}</Button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    .epj__form {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }

    .epj__stage {
      border-radius: var(--radius-l);
      overflow: hidden;
      border: var(--line-hairline) solid var(--border-color-light);
    }
    .epj__stage :global(.show-banner--card) {
      min-block-size: 5.5rem;
      align-content: center;
      border-block-end: 0;
    }

    .epj__preview {
      display: flex;
      align-items: center;
      gap: var(--space-m);
      min-inline-size: 0;
      padding-inline-end: 26%;
    }
    .epj__preview-words {
      flex: 1 1 0;
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .epj__preview-name {
      font-size: var(--text-l);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
      color: var(--heading-color);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .epj__preview-desc {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .epj__identity {
      display: flex;
      flex-direction: column;
      gap: var(--space-m);
    }

    .epj__mark {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
    }
    .epj__mark-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-block-size: var(--control-size-xs);
    }
    .epj__mark-seg :global(.seg) {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      inline-size: 100%;
    }
    .epj__mark-seg :global(.seg__opt) {
      justify-content: center;
    }
    .epj__mark-box {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding: var(--space-s) var(--space-m);
      border-radius: var(--radius-m);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
    }
    .epj__logo-box {
      border-style: dashed;
      border-color: var(--border-color-dark);
    }
    .epj__logo-row {
      display: flex;
      align-items: center;
      gap: var(--space-m);
      min-inline-size: 0;
    }
    .epj__logo-ctrl {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      min-inline-size: 0;
      flex: 1;
    }
    .epj__logo-acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
    }
    .epj__logo-hint {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .epj__logo-style :global(.seg) {
      inline-size: 100%;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .epj__logo-style :global(.seg__opt) {
      justify-content: center;
      font-size: var(--text-xs);
    }
    .epj__file {
      display: none;
    }

    .epj__color {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }
    .epj__clash,
    .epj__collision {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    .epj__fold {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      padding-block-start: var(--space-s);
    }
    .epj__fold-head {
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
    .epj__fold-head::-webkit-details-marker {
      display: none;
    }
    .epj__fold-head:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }
    .epj__fold-title {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
    }
    .epj__fold-meta {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .epj__fold-meta::after {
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
    }
    .epj__fold[open] .epj__fold-meta::after {
      transform: rotate(90deg);
    }
    .epj__fold-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      padding-block-start: var(--space-xs);
    }

    .epj__help {
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .epj__things {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .epj__thing {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-s);
      padding-block: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .epj__thing-name {
      min-inline-size: 0;
      overflow-wrap: anywhere;
      display: grid;
      font-size: var(--text-m);
    }
    .epj__thing-name--off {
      color: var(--text-muted);
    }
    .epj__thing-name small {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .epj__thing-acts {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .epj__hurry {
      display: inline-flex;
      align-items: baseline;
      gap: var(--space-2xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .epj__hurry-input {
      inline-size: 4rem;
      padding: var(--space-2xs) 0;
      border: 0;
      border-block-end: var(--line-hairline) solid var(--border-color-dark);
      background: none;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-align: end;
    }
    .epj__thing-input {
      min-inline-size: 0;
      padding: var(--space-2xs) 0;
      border: 0;
      border-block-end: var(--line-hairline) solid var(--border-color-dark);
      background: none;
      color: inherit;
      font: inherit;
      font-size: var(--text-m);
    }
    .epj__add {
      display: flex;
      align-items: end;
      gap: var(--space-s);
    }
    .epj__add-input {
      flex: 1;
    }
    .epj__move {
      appearance: none;
      min-inline-size: 2.25rem;
      min-block-size: 2.25rem;
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--btn-border-radius);
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .epj__move:disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }
  }
</style>
