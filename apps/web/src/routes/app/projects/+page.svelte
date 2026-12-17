<script lang="ts">
  /**
   * PROYECTOS (ADR-349 § 1, Bloque 1): every show you see, across companies,
   * as the scope says (a pinned company, show or tour narrows it; nothing
   * pinned is all of them). Grouped by company when there is more than one.
   * Each card: its banner, its mark and name (the way to its page), its
   * state, its active lines and its next performances. Reads the frame's
   * caches only (the same keys as the space's portada, `HomeView`): no new
   * request, no new shape.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { docTitle } from '$lib/doc-title';
  import { formatDay, localDayISO } from '$lib/datetime';
  import { perfDayKey } from '$lib/month-events';
  import { appLocale, LOCALE_TAG, t, tradeFor } from '$lib/i18n';
  import { usePins } from '$lib/stores/pins.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import {
    buildLineIndex,
    buildProjectIndex,
    inScope,
    projectUrl,
    resolveScope,
    type NavProject,
    type NavWorkspace,
    type RawLine,
  } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, projectDates, projectDatesQuery, workspacesQueryOptions } from '$lib/nav-queries';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import { managesSpaceIn, writesSpaceIn } from '$lib/workspace-role';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import Button from '$lib/components/Button.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import StateBadge from '$lib/components/StateBadge.svelte';

  const locale = appLocale();
  const pins = usePins();
  const creation = useCreation();

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  const performancesQuery = createQuery(projectDatesQuery());
  let workspaces = $derived<NavWorkspace[]>(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let scope = $derived(resolveScope(pins.pins, workspaces, lineIndex, projectIndex));
  let settled = $derived($workspacesQuery.isSuccess && $projectsQuery.isSuccess);

  let shown = $derived(
    projectIndex.filter((p) => p.status !== 'archived' && inScope(scope, { workspaceId: p.workspaceId, projectId: p.id })),
  );

  // The next confirmed day per project, from the existing portada feed.
  const today = localDayISO();
  function statOf(projectId: string) {
    return projectDates(($performancesQuery.data?.items ?? []).filter(p => p.project?.id === projectId), today);
  }
  function linesOf(projectId: string): number {
    return lineIndex.filter((l) => l.projectId === projectId).length;
  }
  /** Lines and what is coming: real counts only, a zero is not said. */
  function metaOf(p: NavProject): string[] {
    const out: string[] = [];
    const n = linesOf(p.id);
    if (n > 0) out.push(n === 1 ? t('projects.lines_one', locale) : t('projects.lines_many', locale, { n }));
    const st = statOf(p.id);
    if (st.confirmed) out.push(t(st.confirmed === 1 ? 'hall.stat_confirmed_one' : 'hall.stat_confirmed_n', locale, { n: st.confirmed }, tradeFor(p.workspaceId)));
    if (st.holds) out.push(st.holds === 1 ? t('hall.stat_hold_one', locale) : t('hall.stat_hold_many', locale, { n: st.holds }));
    return out;
  }
  function activityOf(p: NavProject): number {
    const st = statOf(p.id);
    return st.confirmed + st.holds;
  }

  function statusLabel(status: string): string {
    if (status === 'draft') return t('project.status_draft', locale);
    if (status === 'active') return t('project.status_active', locale);
    return t('project.status_archived', locale);
  }

  /** By company, busiest show first; a company with no show in scope is not drawn. */
  let groups = $derived.by(() => {
    const byWs = new Map<string, NavProject[]>();
    for (const p of shown) byWs.set(p.workspaceId, [...(byWs.get(p.workspaceId) ?? []), p]);
    return workspaces
      .filter((w) => byWs.has(w.id))
      .map((w) => ({ workspace: w, projects: [...(byWs.get(w.id) ?? [])].sort((a, b) => activityOf(b) - activityOf(a)) }));
  });

  // Where a new show goes: the company in scope, else the first one this person writes in.
  let writable = $derived(workspaces.filter((w) => writesSpaceIn(w)));
  let createIn = $derived(
    writable.find((w) => scope.workspaceIds.includes(w.id)) ??
      writable.find((w) => shown.some((p) => p.workspaceId === w.id)) ??
      writable[0] ??
      null,
  );
</script>

<svelte:head><title>{docTitle(t('nav.projects', locale))}</title></svelte:head>

<div class="projects" aria-busy={$workspacesQuery.isPending || $projectsQuery.isPending}>
  <LensHeader>
    {#snippet title()}<LensTitle text={t('nav.projects', locale)} />{/snippet}
    {#snippet tools()}
      {#if createIn}
        <Button
          size="s"
          variant="secondary"
          onclick={() => creation.openProject({ workspaceId: createIn?.id, lockWorkspace: writable.length <= 1 })}
        >{t('projects.new', locale)}</Button>
      {/if}
    {/snippet}
  </LensHeader>

  {#if settled && shown.length === 0}
    <EmptyLine text={t('projects.empty', locale)} />
  {/if}

  <div class="projects__groups">
  {#each groups as g (g.workspace.id)}
    <section class="projects__group" class:projects__group--single={g.projects.length === 1} aria-labelledby="projects-ws-{g.workspace.id}">
        <div class="projects__head">
          <h2 id="projects-ws-{g.workspace.id}" class="block-title">
            <a href="/app/{g.workspace.slug}" class="projects__space">
              <IdentityMark space={{ name: g.workspace.name, mark: g.workspace.mark_url }} size="1.5rem" decorative />
              <span class="space-name">{spaceName(g.workspace.name)}</span>
              <span class="projects__count">{g.projects.length}</span>
            </a>
          </h2>
            {#if managesSpaceIn(g.workspace)}
              <button
                type="button"
                class="projects__ws-edit hit"
                aria-label={`${t('workspace.edit_title', locale)}: ${spaceName(g.workspace.name)}`}
                data-testid="projects-ws-edit"
                onclick={() => creation.openEditWorkspace(g.workspace.id)}
              >
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" />
                </svg>

              </button>
            {/if}
        </div>
      <ul class="projects__grid" role="list">
        {#each g.projects as p (p.id)}
          {@const accent = p.mark?.accent ?? accentVarFor(p)}
          {@const meta = metaOf(p)}
          {@const next = statOf(p.id).next}
          <li class="pcard" style={`--c: ${accent}`} data-testid="project-card">
            <ShowBanner projectId={p.id} variant="card" {accent} seed={p.slug || p.id} />
            <div class="pcard__body">
              <div class="pcard__kicker">
                <span>{t('hall.project_tag', locale, undefined, tradeFor(p.workspaceId))}</span>
                <span class="pcard__kicker-end">
                  <StateBadge label={statusLabel(p.status)} tone={p.status === 'draft' ? 'faint' : 'neutral'} />
                  {#if p.canEdit}
                    <button
                      type="button"
                      class="pcard__edit hit"
                      aria-label={`${t('project.edit_title', locale)}: ${p.name}`}
                      title={t('project.edit_title', locale)}
                      data-testid="project-card-edit"
                      onclick={() => creation.openEditProject(p.id)}
                    >
                      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" />
                      </svg>
                    </button>
                  {/if}
                </span>
              </div>
              <a class="pcard__name block-title" href={projectUrl(p)}>
                <IdentityMark variant="full" {accent} initials={p.mark?.initials} icon={p.mark?.icon} markMode={p.mark?.markMode} markUrl={p.mark?.markUrl} markStyle={p.mark?.markStyle} slug={p.slug} name={p.name} size="var(--control-size-xs)" decorative />
                <span class="visually-hidden">{p.name}</span>
              </a>
              <p class="pcard__meta">
                {#if meta.length > 0}
                  {#each meta as m, i (i)}<span>{m}</span>{/each}
                {:else}
                  <span>{t('hall.no_activity', locale)}</span>
                {/if}
              </p>
              {#if next}
                <p class="pcard__next">
                  {[formatDay(perfDayKey(next), { locale: LOCALE_TAG[locale], today }), next.city].filter(Boolean).join(' · ')}
                </p>
              {/if}
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
  </div>
</div>

<style>
  @layer components {
    .projects {
      display: grid;
      gap: var(--space-l);
    }
    .projects :global(.lenshead__titlerow) {
      flex-wrap: wrap;
    }
    .projects :global(.lenshead__lead) {
      flex: 1 0 max-content;
    }
    .projects :global(.lenshead__tools) {
      flex-wrap: wrap;
    }
    .projects__groups {
      display: grid;
      gap: var(--space-l) var(--space-m);
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
      container-type: inline-size;
    }
    .projects__group {
      grid-column: 1 / -1;
      min-inline-size: 0;
      align-content: start;
      display: grid;
      gap: var(--space-s);
    }
    .projects__group--single { grid-column: auto; }
    .projects__head, .projects__space {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .projects__head h2 { min-inline-size: 0; margin: 0; }
    .projects__space {
      min-block-size: var(--touch-target);
      color: var(--heading-color);
      text-decoration: none;
    }
    @media (hover: hover) {
      .projects__space:hover .space-name { color: var(--text-muted); }
    }
    .projects__space .space-name { overflow-wrap: anywhere; }
    .projects__count { font: var(--text-xs)/1 var(--font-sans); color: var(--text-muted); }
    .projects__head .projects__ws-edit { margin-inline-start: auto; }
    .projects__grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
      gap: var(--space-m);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .pcard {
      position: relative;
      display: grid;
      grid-template-rows: auto 1fr;
      grid-template-columns: minmax(0, 1fr);
      overflow: hidden;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
      box-shadow: var(--shadow-poster-rest);
      transition:
        border-color var(--transition),
        box-shadow var(--duration-slow) var(--ease-snappy),
        transform var(--duration-slow) var(--ease-snappy);
    }
    .pcard__body {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      min-inline-size: 0;
      padding: var(--space-m);
    }
    .pcard__next {
      display: flex;
      justify-content: space-between;
      gap: var(--space-s);
      margin: var(--space-xs) 0 0;
      padding-block-start: var(--space-s);
      border-block-start: var(--divider-light);
      font-size: var(--text-s);
      font-weight: 500;
      overflow-wrap: anywhere;
    }
    .pcard__kicker {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .pcard__kicker-end {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .pcard__edit,
    .projects__ws-edit {
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-2xs);
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .pcard .pcard__edit {
      position: absolute;
      inset-block-start: var(--space-s);
      inset-inline-end: var(--space-s);
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      background: var(--bg-ultra-light);
      box-shadow: var(--surface-rim);
      padding: 0;
    }
    @media (hover: hover) and (pointer: fine) {
      .pcard:not(:hover, :has(:focus-visible)) .pcard__edit,
      .projects__head:not(:hover, :has(:focus-visible)) .projects__ws-edit {
        opacity: 0;
        pointer-events: none;
      }
    }
    .projects__ws-edit {
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-xs);
    }
    .pcard__edit svg,
    .projects__ws-edit svg {
      inline-size: 0.85rem;
      block-size: 0.85rem;
      flex: none;
    }
    .pcard__edit:focus-visible,
    .projects__ws-edit:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .pcard__kicker :global(.badge) {
      --badge-background: var(--bg-light);
      --badge-border: transparent;
    }
    .pcard__name {
      position: static;
      --mark-name-ink: var(--heading-color);
      font-size: var(--text-xl);
      --mark-name-gap: var(--space-s);
      display: inline-flex;
      align-items: center;
      align-self: flex-start;
      max-inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(--touch-target);
      text-decoration: none;
      transition: opacity var(--transition);
    }
    .pcard__name::before {
      content: '';
      position: absolute;
      inset: 0;
    }
    .pcard__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-xs);
      margin: 0 0 auto;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .pcard__meta > :not(:last-child)::after {
      content: '·';
      margin-inline-start: var(--space-xs);
      color: var(--text-faint);
    }
    .pcard:has(:focus-visible) {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--space-2xs);
    }
    @media (hover: hover) {
      .pcard:hover {
        border-color: color-mix(in oklch, var(--c) 55%, var(--border-color-dark));
        box-shadow: var(--shadow-poster-hover);
        transform: translateY(-2px);
      }
      .pcard__name:hover {
        opacity: 0.82;
      }
      .pcard__edit:hover,
      .projects__ws-edit:hover {
        background: var(--bg-box-hover);
        color: var(--heading-color);
      }
    }
    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      .pcard:hover :global(.show-banner__svg) {
        transform: scale(1.03);
      }
    }
  }
</style>
