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
  import { fetchJSON } from '$lib/api';
  import { appLocale, t, tradeFor } from '$lib/i18n';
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
  import { activeProjectsQueryOptions, allLinesQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import { writesSpaceIn } from '$lib/workspace-role';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import Button from '$lib/components/Button.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import StateBadge from '$lib/components/StateBadge.svelte';

  const locale = appLocale();
  const pins = usePins();
  const creation = useCreation();

  type Performance = {
    id: string;
    status: string;
    project: { id: string } | null;
  };

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  // The portada's own read (`HomeView`): the same key, the same shape.
  const performancesQuery = createQuery({
    queryKey: ['today-performances'],
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      fetchJSON<{ items: Performance[] }>(
        `/api/performances?status=any&from=${new Date().toISOString().slice(0, 10)}&limit=200`,
        signal,
      ),
  });

  let workspaces = $derived<NavWorkspace[]>(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let scope = $derived(resolveScope(pins.pins, workspaces, lineIndex, projectIndex));
  let settled = $derived($workspacesQuery.isSuccess && $projectsQuery.isSuccess);

  let shown = $derived(
    projectIndex.filter((p) => p.status !== 'archived' && inScope(scope, { workspaceId: p.workspaceId, projectId: p.id })),
  );

  function statOf(projectId: string) {
    const list = ($performancesQuery.data?.items ?? []).filter((p) => p.project?.id === projectId);
    return {
      confirmed: list.filter((p) => ['confirmed', 'done', 'invoiced', 'paid'].includes(p.status)).length,
      holds: list.filter((p) => p.status.startsWith('hold')).length,
    };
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
    if (st.confirmed) out.push(t('hall.stat_confirmed_n', locale, { n: st.confirmed }));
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
  let grouped = $derived(groups.length > 1);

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
        <Button size="s" variant="secondary" onclick={() => creation.openProject({ workspaceId: createIn?.id })}
          >{t('projects.new', locale)}</Button
        >
      {/if}
    {/snippet}
  </LensHeader>

  {#if settled && shown.length === 0}
    <EmptyLine text={t('projects.empty', locale)} />
  {/if}

  {#each groups as g (g.workspace.id)}
    <section class="projects__group" aria-labelledby={grouped ? `projects-ws-${g.workspace.id}` : undefined}>
      {#if grouped}
        <div class="projects__head">
          <BlockHead title={spaceName(g.workspace.name)} titleId={`projects-ws-${g.workspace.id}`} count={g.projects.length} />
        </div>
      {/if}
      <ul class="projects__grid" role="list">
        {#each g.projects as p (p.id)}
          {@const accent = p.mark?.accent ?? accentVarFor(p)}
          {@const meta = metaOf(p)}
          <li class="pcard" style={`--c: ${accent}`} data-testid="project-card">
            <ShowBanner variant="card" {accent} seed={p.slug || p.id}>
              <div class="pcard__cover">
                <div class="pcard__kicker">
                  <span class="pcard__tag">{t('hall.project_tag', locale, undefined, tradeFor(p.workspaceId))}</span>
                  <StateBadge label={statusLabel(p.status)} tone={p.status === 'draft' ? 'faint' : 'neutral'} />
                </div>
                <a class="pcard__name block-title" href={projectUrl(p)}>
                  <IdentityMark variant="full" {accent} initials={p.mark?.initials} icon={p.mark?.icon} slug={p.slug} name={p.name} size="var(--scope-mark)" decorative />
                  <span class="visually-hidden">{p.name}</span>
                </a>
              </div>
            </ShowBanner>
            <div class="pcard__body">
              <p class="pcard__meta">
                {#if meta.length > 0}
                  {#each meta as m, i (i)}<span>{m}</span>{/each}
                {:else}
                  <span>{t('hall.no_activity', locale)}</span>
                {/if}
              </p>
            </div>
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>

<style>
  @layer components {
    .projects {
      display: grid;
      gap: var(--space-l);
    }
    .projects__group {
      display: grid;
      gap: var(--space-s);
    }
    .projects__grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
      gap: var(--space-m);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .pcard {
      position: relative;
      display: grid;
      align-content: start;
      overflow: hidden;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
      transition: border-color var(--transition);
    }
    .pcard__cover {
      display: grid;
      gap: var(--space-s);
      min-inline-size: 0;
    }
    .pcard__body {
      display: grid;
      gap: var(--space-xs);
      min-inline-size: 0;
      padding-block: var(--space-s);
      padding-inline: var(--space-m);
    }
    .pcard__kicker {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
    }
    .pcard__kicker :global(.badge) {
      --badge-background: color-mix(in oklch, var(--bg-ultra-light) 82%, transparent);
      --badge-border: transparent;
      backdrop-filter: blur(4px);
    }
    .pcard__tag {
      font-size: var(--text-xs);
      font-weight: 600;
      letter-spacing: var(--tracking-l);
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .pcard__name {
      --mark-name-ink: var(--heading-color);
      --mark-name-gap: var(--space-s);
      display: inline-flex;
      align-items: center;
      justify-self: start;
      max-inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(--touch-target);
      text-decoration: none;
      transition: opacity var(--transition);
    }
    .pcard__name::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    .pcard__meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2xs) var(--space-xs);
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .pcard__meta > :not(:last-child)::after {
      content: '·';
      margin-inline-start: var(--space-xs);
      color: var(--text-faint);
    }
    @media (hover: hover) {
      .pcard:hover {
        border-color: var(--border-color-dark);
      }
      .pcard__name:hover {
        opacity: 0.78;
      }
    }
  }
</style>
