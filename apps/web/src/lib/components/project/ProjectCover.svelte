<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { createMutation, useQueryClient } from '@tanstack/svelte-query';
  import { ApiError, mutateJSON } from '$lib/api';
  import { appLocale, t } from '$lib/i18n';
  import { invalidatePerformanceFeeds } from '$lib/plan-create';
  import { invalidateDateFeeds } from '$lib/date';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName, type EditableProject, type IdentitySibling } from '$lib/utils/identity';
  import { SHOW_MOTIFS, type ShowMotifKind } from '$lib/show-motif';
  import { coverChoice, saveCoverChoice } from '$lib/show-cover';
  import { addToast } from '../Toast.svelte';
  import IdentityMark from '../IdentityMark.svelte';
  import ShowBanner from '../ShowBanner.svelte';
  import EditProjectDialog from '../EditProjectDialog.svelte';
  import ProjectIconPicker from '../create/ProjectIconPicker.svelte';
  import AccentSwatchPicker from '../create/AccentSwatchPicker.svelte';
  import Button from '../Button.svelte';
  import Input from '../Input.svelte';
  import Textarea from '../Textarea.svelte';

  interface Props {
    project: EditableProject;
    company: { name: string; slug: string; mark_url?: string | null };
    siblings: IdentitySibling[];
    editable: boolean;
    publicHref: string;
    facts: Snippet;
  }
  let { project, company, siblings, editable, publicHref, facts }: Props = $props();
  const locale = appLocale();
  const queryClient = useQueryClient();
  type Section = 'text' | 'icon' | 'cover';
  let section = $state<Section | null>(null);
  let panel = $state<HTMLFormElement>();
  let root = $state<HTMLElement>();
  let origin = '';
  const motifLabel = {
    proscenium: 'project.cover_proscenium',
    route: 'project.cover_route',
    rigging: 'project.cover_rigging',
    amphitheatre: 'project.cover_amphitheatre',
    horizon: 'project.cover_horizon',
    grid: 'project.cover_grid',
  } as const;
  let settings = $state(false);
  let name = $state('');
  let description = $state('');
  let icon = $state<string | null>(null);
  let accent = $state<string | null>(null);
  let motif = $state<ShowMotifKind | null>(null);
  let tone = $derived(accentVarFor(section === 'cover' ? { slug: project.slug, accent } : project));

  async function begin(which: Section, focusDescription = false) {
    origin = focusDescription ? 'description' : which;
    name = project.name;
    description = project.description ?? '';
    icon = project.icon ?? null;
    accent = project.accent ?? null;
    motif = coverChoice(project.id);
    section = which;
    await tick();
    panel?.querySelector<HTMLElement>(focusDescription ? 'textarea' : 'input, [aria-checked="true"], button')?.focus();
  }

  async function finish() {
    section = null;
    await tick();
    root?.querySelector<HTMLElement>(`[data-edit="${origin}"]`)?.focus({ preventScroll: true });
  }

  // Patch only the part opened here. Editing text cannot replace another
  // person's colour, uploaded logo, permissions or preparation checklist.
  const save = createMutation({
    mutationFn: async () => {
      if (!editable || !section) throw new Error(t('project.no_permission', locale));
      const patch = section === 'text'
        ? { name: name.trim(), description: description.trim() }
        : section === 'icon'
          ? { icon, mark_mode: 'icon' }
          : accent !== (project.accent ?? null) ? { accent } : null;
      if (patch) {
        await mutateJSON('PATCH', '/api/projects/' + project.id, patch);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['projects'] }),
          queryClient.invalidateQueries({ queryKey: ['project', project.slug] }),
          invalidatePerformanceFeeds(queryClient),
        ]);
        invalidateDateFeeds(queryClient);
      }
      if (section === 'cover' && motif !== coverChoice(project.id) && !saveCoverChoice(project.id, motif)) {
        throw new Error(t('project.cover_failed', locale));
      }
    },
    onSuccess: () => {
      addToast({ tone: 'success', message: t('edit.saved', locale) });
      void finish();
    },
    onError: (err) => addToast({
      tone: 'danger', title: t('edit.not_saved', locale),
      message: err instanceof ApiError && err.status === 403 ? t('project.no_permission', locale) : err.message,
    }),
  });
</script>

{#snippet mark()}
  <IdentityMark accent={tone} initials={project.initials} icon={section === 'icon' ? icon : project.icon}
    markMode={section === 'icon' ? 'icon' : project.mark_mode} markUrl={project.mark_url} markStyle={project.mark_style}
    slug={project.slug} name={project.name} size="2rem" />
{/snippet}

<svelte:window onkeydown={(e) => {
  if (section && e.key === 'Escape' && !e.isComposing && !$save.isPending && e.target instanceof Node && panel?.contains(e.target)) {
    e.preventDefault();
    void finish();
  }
}} />

<header class="cover" bind:this={root}>
  <ShowBanner projectId={project.id} seed={project.slug} variant="hero" accent={tone} preview={section === 'cover' ? motif : undefined}>
    <div class="cover__body">
      <a class="cover__company" href="/app/{company.slug}">
        <IdentityMark space={{ name: company.name, mark: company.mark_url }} size="1.25rem" decorative />
        <span class="space-name">{spaceName(company.name)}</span>
      </a>
      <div class="cover__title">
        {#if editable && !section}
          <button type="button" class="cover__edit hit" aria-label={t('project.icon', locale)} data-edit="icon" onclick={() => begin('icon')}>
            {@render mark()}
          </button>
          <h1><button type="button" class="cover__edit hit" data-edit="text" onclick={() => begin('text')}>{project.name}</button></h1>
        {:else}
          {@render mark()}
          <h1>{section === 'text' ? name.trim() || project.name : project.name}</h1>
        {/if}
      </div>
      {#if editable && !section}
        <button type="button" class="cover__edit cover__about hit" data-testid="project-description" data-edit="description" onclick={() => begin('text', true)}>
          {project.description || t('project.description_add', locale)}
        </button>
      {:else if project.description}
        <p class="cover__about" data-testid="project-description">{project.description}</p>
      {/if}
    </div>
    {#if editable && !section}
      <button type="button" class="cover__art btn--secondary btn--xs" data-edit="cover" onclick={() => begin('cover')}>{t('project.cover_edit', locale)}</button>
    {/if}
  </ShowBanner>

  {#if section && editable}
    <form class="cover__editor" bind:this={panel} onsubmit={(e) => { e.preventDefault(); if (!$save.isPending) $save.mutate(); }}>
      {#if section === 'text'}
        <Input label={t('conversations.col_name', locale)} name="project-name" bind:value={name} stack required maxlength={80} disabled={$save.isPending} />
        <Textarea label={t('project.description', locale)} bind:value={description} maxlength={280} counter rows={3} disabled={$save.isPending} />
      {:else if section === 'icon'}
        <ProjectIconPicker bind:icon autoSeed={project.slug} accent={tone} disabled={$save.isPending} />
      {:else}
        <fieldset class="cover__choices" disabled={$save.isPending}>
          <legend>{t('project.cover_local', locale)}</legend>
          {#each [null, ...SHOW_MOTIFS] as option (option ?? 'auto')}
            <button type="button" aria-pressed={motif === option} onclick={() => motif = option}
              aria-label={option ? t(motifLabel[option], locale) : t('project.icon_auto', locale)}>
              {#if option}
                <ShowBanner variant="card" accent={tone} seed={project.slug} preview={option} />
              {:else}
                {t('project.icon_auto', locale)}
              {/if}
            </button>
          {/each}
        </fieldset>
        <AccentSwatchPicker bind:accent autoSlug={project.slug} label={t('project.cover_colour', locale)} disabled={$save.isPending} />
      {/if}
      <div class="cover__actions">
        <Button size="s" variant="quiet" onclick={finish} disabled={$save.isPending}>{t('create.cancel', locale)}</Button>
        <Button type="submit" size="s" loading={$save.isPending} disabled={section === 'text' && !name.trim()}>{t('ui.save', locale)}</Button>
      </div>
    </form>
  {/if}
  <div class="cover__foot">
    <div class="cover__facts">{@render facts()}</div>
    <div class="cover__actions">
      <a class="btn--secondary btn--xs" href={publicHref} data-testid="project-public-link">{t('project.public_sheet', locale)}</a>
      {#if editable && !section}
        <button type="button" class="btn--quiet btn--xs" data-testid="project-settings" onclick={() => settings = true}>{t('project.configuration', locale)}</button>
      {/if}
    </div>
  </div>
</header>
{#if editable}
  <EditProjectDialog bind:open={settings} {project} {siblings} />
{/if}

<style>
  @layer components {
    .cover, .cover__body, .cover__editor { display: grid; min-inline-size: 0; gap: var(--space-s); }
    .cover :global(.show-banner--hero) { min-block-size: 0; }
    /* Company, title and description are one head: a step tighter than the
       cover's blocks, or the description reads as a line apart. */
    .cover__body { width: min(68%, var(--calm-measure)); justify-items: start; overflow-wrap: anywhere; gap: var(--space-xs); }
    .cover__company, .cover__title, .cover__foot, .cover__facts, .cover__actions {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .cover__foot, .cover__facts, .cover__actions { flex-wrap: wrap; }
    .cover__foot { justify-content: space-between; }
    .cover__facts { font-size: var(--text-s); color: var(--text-muted); }
    .cover__company { color: var(--heading-color); font-size: var(--text-s); }
    .cover__actions { justify-content: flex-end; gap: var(--space-xs); }
    .cover__title h1 { margin: 0; font-size: var(--text-xxl); line-height: 1.12; }
    .cover__edit {
      background: none;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      padding: 0;
      text-align: start;
      border: none;
      cursor: pointer;
      overflow-wrap: anywhere;
      border-radius: var(--radius-s);
    }
    .cover__edit:focus-visible { background: var(--bg-ultra-light); }
    @media (hover: hover) {
      .cover__edit:hover { background: var(--bg-ultra-light); }
    }
    .cover__about { font-size: var(--text-s); margin: 0; white-space: pre-line; }
    .cover__art { position: absolute; inset-block-end: var(--space-s); inset-inline-end: var(--space-s); }
    @media (hover: hover) and (pointer: fine) {
      .cover:not(:hover, :focus-within) .cover__art { opacity: 0; }
    }
    .cover__editor {
      padding: var(--space-m);
      border: var(--divider-light);
      border-radius: var(--radius-l);
    }
    .cover__choices {
      display: grid;
      gap: var(--space-xs);
      grid-template-columns: repeat(auto-fit, minmax(min(4rem,100%), 1fr));
      padding: 0;
      margin: 0;
      border: none;
      min-inline-size: 0;
    }
    .cover__choices legend { margin-block-end: var(--space-s); font-size: var(--text-s); }
    .cover__choices button {
      overflow: hidden;
      border-radius: var(--radius-m);
      border: var(--divider-light);
      background: var(--bg-light);
      padding: 0;
      color: var(--text-color);
      cursor: pointer;
      min-block-size: var(--touch-target);
      font-size: var(--text-s);
    }
    .cover__choices button[aria-pressed='true'] { outline: var(--focus-width) solid var(--heading-color); }
    @media (max-width: 47.999rem) {
      .cover__body { width: 100%; }
      .cover__art { position: relative; inset: auto; margin-block-start: var(--space-s); }
    }
  }
</style>
