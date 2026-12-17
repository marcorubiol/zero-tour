<script lang="ts">
  /**
   * Space portada — the `/app/[workspace]/` surface (ADR-062 edit surface #1;
   * portada-only since 2026-07-17): space masthead (kicker · name · about,
   * with its edit) over its projects and their lines. The figures and the
   * «Próximos 7 días» agenda went with § 70 (the ADR that amends ADR-154
   * § 11-12): Hoy and the lenses already say both.
   *
   * This used to double as the cross-space home digest; that surface died
   * when the hall landed (`/app`, now the Desk itself, ADR-137) and the
   * manual pin UI (card PIN chips, ScopeStrip) was removed — scopes are
   * built in the left rail and ⌘K only. The pins STORE remains the scope
   * engine; this page just no longer grows UI for it.
   *
   * The project is the unit of thought (the show); cards are ordered by
   * activity (confirmed + holds ahead).
   */

  import { docTitle } from '$lib/doc-title';
  import { createQuery } from '@tanstack/svelte-query';
  import { lineKindSvg } from '$lib/utils/line-kind';
  import { useCreation } from '$lib/stores/creation.svelte';
  import {
    buildLineIndex,
    buildProjectIndex,
    lineUrl,
    projectUrl,
    type NavLine,
    type NavProject,
    type NavWorkspace,
    type RawLine,
    type RawProject,
  } from '$lib/nav';
  import {
    projectDatesQuery, projectDates, type ProjectPerformance as Performance,
    workspacesQueryOptions,
    activeProjectsQueryOptions,
    allLinesQueryOptions,
  } from '$lib/nav-queries';
  import { appLocale, t, tradeFor } from '$lib/i18n';
  import { dayMonthYear, localDayISO } from '$lib/datetime';

  const locale = appLocale();
  import { accentVarFor } from '$lib/utils/accent';
  import { spaceName } from '$lib/utils/identity';
  import RecordHead from '$lib/components/RecordHead.svelte';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import StateBadge from '$lib/components/StateBadge.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import EditWorkspaceDialog from '$lib/components/EditWorkspaceDialog.svelte';
  import { managesSpaceIn, writesSpaceIn } from '$lib/workspace-role';

  interface Props {
    /** The space this portada is about (the /app/[slug]/ segment). */
    workspaceSlug?: string;
  }
  let { workspaceSlug = '' }: Props = $props();

  const creation = useCreation();

  // Space portada: the edit-space dialog (opened from the masthead pencil).
  let editOpen = $state(false);

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  const performancesQuery = createQuery(projectDatesQuery());
  let workspaces = $derived<NavWorkspace[]>($workspacesQuery.data?.items ?? []);
  // The workspace this portada is about (null while the list is loading).
  let currentWorkspace = $derived(
    workspaces.find((w) => w.slug === workspaceSlug) ?? null,
  );
  // Only an owner/admin of this space edits it (`update_workspace` checks
  // owner/admin); guests and viewers do not get a door that answers 403.
  let canManageSpace = $derived(managesSpaceIn(currentWorkspace));
  let makesProjects = $derived(currentWorkspace ? writesSpaceIn(currentWorkspace) : true);
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let rawProjectById = $derived(
    new Map(($projectsQuery.data?.items ?? []).map((p) => [p.id, p] as const)),
  );
  let lineIndex = $derived(buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []));
  let performances = $derived<Performance[]>($performancesQuery.data?.items ?? []);

  function projectStatusLabel(status: string): string {
    if (status === 'draft') return t('project.status_draft', locale);
    if (status === 'active') return t('project.status_active', locale);
    if (status === 'archived') return t('project.status_archived', locale);
    return status;
  }

  function projectDateRange(raw: RawProject | undefined): string {
    if (!raw || (!raw.starts_on && !raw.ends_on)) return '';
    const from = raw.starts_on ? dayMonthYear(raw.starts_on) : '';
    const to = raw.ends_on ? dayMonthYear(raw.ends_on) : '';
    if (from && to) return `${from} → ${to}`;
    return from || to;
  }

  // ── Project cards ─────────────────────────────────────────────────────
  function perfsForLine(lineId: string): Performance[] {
    return performances.filter((p) => p.line_id === lineId);
  }
  function perfsForProject(projectId: string): Performance[] {
    return performances.filter((p) => p.project?.id === projectId);
  }
  function statOf(list: Performance[]) {
    return projectDates(list, localDayISO());
  }
  /** Upcoming activity on the project and its lines, omitting zero counts. */
  function activityLabel(list: Performance[], workspaceId: string): string {
    const st = statOf(list);
    const parts: string[] = [];
    if (st.confirmed) parts.push(t(st.confirmed === 1 ? 'hall.stat_confirmed_one' : 'hall.stat_confirmed_n', locale, { n: st.confirmed }, tradeFor(workspaceId)));
    if (st.holds) parts.push(st.holds === 1 ? t('hall.stat_hold_one', locale) : t('hall.stat_hold_many', locale, { n: st.holds }));
    return parts.join(' · ');
  }

  function linesOfProject(projectId: string): NavLine[] {
    return lineIndex.filter((l) => l.projectId === projectId);
  }

  // Busiest first: project.updated_at (the API order) goes stale because
  // working the show touches its dates and lines, never the project row. Sort
  // is stable, so zero-activity ties keep the API order.
  function activityOf(p: NavProject): number {
    const st = statOf(perfsForProject(p.id));
    return st.confirmed + st.holds;
  }
  let orderedProjects = $derived(
    [...projectIndex].sort((a, b) => activityOf(b) - activityOf(a)),
  );
  let projectsSettled = $derived(!$projectsQuery.isPending && !$workspacesQuery.isPending);

  // This space's projects only.
  let visibleProjects = $derived(
    currentWorkspace
      ? orderedProjects.filter((p) => p.workspaceId === currentWorkspace.id)
      : [],
  );

  // Masthead kicker: the home base, a real field (ADR-062). The discipline
  // left with tarea 135: the trade in Ajustes is what says how Zerø Tour speaks.
  let spaceKicker = $derived(currentWorkspace?.city ?? '');

  // The space uses its own symbol. Hues identify its shows.
  let crumbs = $derived(
    currentWorkspace ? [{ label: t('workspace.label', locale) }] : [],
  );
</script>

<svelte:head><title>{docTitle(currentWorkspace ? spaceName(currentWorkspace.name) : null)}</title></svelte:head>

<!-- Plain <div> (not <section>) so it dodges base.css's section defaults (big
     padding-block + a space-l flex gap between children); the vertical rhythm
     here is controlled by each element's own margin. Width: .shell__content. -->
<div class="home">
  {#if currentWorkspace}
    <RecordHead
      {crumbs}
      title={spaceName(currentWorkspace.name)}
      spaceTitle
    >
      {#snippet mark()}
        <IdentityMark space={{ name: currentWorkspace?.name, mark: currentWorkspace?.mark_url }} size="2rem" decorative />
      {/snippet}
      {#snippet actions()}
        {#if canManageSpace}
          <Menu
            triggerClass="btn--quiet btn--s"
            label={t('project.configuration', locale)}
            triggerAttrs={{ 'data-testid': 'space-actions' }}
          >
            {#snippet children({ close })}
              <li role="none">
                <button type="button" class="menu__item" role="menuitem" data-testid="space-edit" onclick={() => { close(false); editOpen = true; }}>
                  {t('workspace.edit_title', locale)}
                </button>
              </li>
              <li role="none">
                <a role="menuitem" class="menu__item" href="/app/{workspaceSlug}/settings?section=space#mark" onclick={() => close(false)}>
                  {t('settings.mark_kicker', locale)}
                </a>
              </li>
            {/snippet}
          </Menu>
        {/if}
      {/snippet}
      {#snippet facts()}
        {#if spaceKicker}<span>{spaceKicker}</span>{/if}
      {/snippet}
    </RecordHead>
    {#if currentWorkspace.description}
      <p class="space-head__about">{currentWorkspace.description}</p>
    {/if}
  {/if}
  {#if currentWorkspace}
    <EditWorkspaceDialog bind:open={editOpen} workspace={currentWorkspace} />
  {/if}

  {#if visibleProjects.length > 0 || projectsSettled}
    <div class="home__projects-head">
      <BlockHead title={t('hall.projects', locale)} count={visibleProjects.length}>
        {#if makesProjects}
          <button
            type="button"
            class="btn--secondary btn--s"
            onclick={() => creation.openProject(currentWorkspace ? { workspaceId: currentWorkspace.id } : undefined)}
          >{t('hall.new_project', locale, undefined, tradeFor(currentWorkspace?.id))}</button>
        {/if}
      </BlockHead>
    </div>
    <div class="home__projects">
      {#each visibleProjects as unit (unit.id)}
        {@const raw = rawProjectById.get(unit.id)}
        {@const showAccent = unit.mark?.accent ?? accentVarFor(unit)}
        {@const dateRange = projectDateRange(raw)}
        <article class="pcard" style={`--c: ${showAccent}`}>
          <ShowBanner projectId={unit.id} variant="card" accent={showAccent} seed={unit.slug || unit.id} />
          <div class="pcard__head">
            <div class="pcard__kicker">
              <span>{t('hall.project_tag', locale, undefined, tradeFor(unit.workspaceId))}</span>
              <StateBadge label={projectStatusLabel(unit.status)} tone={unit.status === 'active' ? 'neutral' : 'faint'} />
            </div>
            <a class="pcard__name block-title" href={projectUrl(unit)}>
              <IdentityMark
                variant="full"
                accent={showAccent}
                initials={unit.mark?.initials}
                icon={unit.mark?.icon}
                markMode={unit.mark?.markMode}
                markUrl={unit.mark?.markUrl}
                markStyle={unit.mark?.markStyle}
                slug={unit.slug}
                name={unit.name}
                size="var(--control-size-xs)"
                decorative
              /><span class="visually-hidden">{unit.name}</span>
            </a>
            <p class="pcard__meta">
              <span>{activityLabel(perfsForProject(unit.id), unit.workspaceId) || t('hall.no_activity', locale)}</span>
              {#if raw?.outdoor}<span>{t('sun.outdoor', locale)}</span>{/if}
            </p>
            {#if dateRange}<p class="pcard__dates">{dateRange}</p>{/if}
          </div>
          <div class="pcard__lines">
            {#each linesOfProject(unit.id) as line (line.id)}
              {@const stat = activityLabel(perfsForLine(line.id), line.workspaceId)}
              <a class="pcard__line" href={lineUrl(line)}>
                <span class="pcard__g" aria-hidden="true">{@render lineKindSvg(line.kind)()}</span>
                <span class="pcard__ln">
                  {line.name}
                  {#if stat}<span class="pcard__line-stat">{stat}</span>{/if}
                </span>
                <span class="pcard__go" aria-hidden="true">›</span>
              </a>
            {:else}
              <EmptyLine text={t('hall.no_lines', locale, undefined, tradeFor(unit.workspaceId))} />
            {/each}
            <!-- 229 (ADR-334): a line is added by whoever edits the show. -->
            {#if unit.canEdit}
              <div class="pcard__new">
                <button
                  type="button"
                  class="btn--quiet btn--s"
                  onclick={() => creation.openLine({ workspaceId: unit.workspaceId, projectId: unit.id })}
                >{t('hall.new_line', locale)}</button>
              </div>
            {/if}
          </div>
        </article>
      {/each}
    </div>
  {/if}
</div>

<style>
  @layer components {
    /* ── space portada masthead ── */
    .space-head__about {
      max-inline-size: 40rem;
      margin-block: var(--space-s) 0;
      font-size: var(--text-m);
      line-height: 1.55;
      color: var(--text-muted);
    }

    /* ── projects grid ── */
    .home__projects-head {
      margin-block: var(--space-l) var(--space-s);
    }
    .home__projects {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
      gap: var(--space-m);
    }

    .pcard {
      position: relative;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: auto auto 1fr;
      row-gap: 0;
      min-inline-size: 0;
      overflow: hidden;
      border: var(--divider-light);
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
      transition: border-color var(--transition);
    }
    .pcard__head {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: var(--space-xs);
      padding: var(--space-m);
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
    .pcard__kicker :global(.badge) {
      --badge-background: var(--bg-light);
      --badge-border: transparent;
    }
    /* Extend the project link over its poster, leaving each line independent. */
    .pcard__name::before {
      content: '';
      position: absolute;
      inset: 0;
    }
    .pcard__name {
      position: static;
      --mark-name-ink: var(--heading-color);
      --mark-name-gap: var(--space-s);
      display: inline-flex;
      align-items: center;
      justify-self: start;
      min-block-size: var(--touch-target);
      max-inline-size: 100%;
      min-inline-size: 0;
      font-size: var(--text-xl);
      text-decoration: none;
    }
    .pcard__name::after {
      /* The whole poster is already a touch target through ::before. */
      content: none;
    }
    .pcard__dates {
      margin: 0;
      font-size: var(--text-xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .pcard__meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs) var(--space-xs);
      margin: 0;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    .pcard__meta > :not(:last-child)::after {
      content: '·';
      margin-inline-start: var(--space-xs);
      color: var(--text-faint);
    }
    .pcard__lines {
      position: relative;
      display: flex;
      flex-direction: column;
      margin-inline: var(--space-m);
      padding-block: var(--space-xs);
      border-block-start: var(--divider-light);
    }
    .pcard__line {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding: var(--space-xs);
      margin-inline: calc(-1 * var(--space-xs));
      border-radius: var(--radius-m);
      font-size: var(--text-s);
      color: var(--text-color);
      text-decoration: none;
    }
    .pcard__g {
      flex: none;
      display: grid;
      place-items: center;
      inline-size: var(--control-size-xs);
      aspect-ratio: 1;
      border-radius: var(--radius-m);
      background: var(--bg-light);
    }
    .pcard__ln {
      flex: 1;
      min-inline-size: 0;
      overflow-wrap: anywhere;
      font-weight: 500;
    }
    .pcard__line-stat {
      display: block;
      font-size: var(--text-xs);
      font-weight: 400;
      color: var(--text-muted);
    }
    .pcard__go {
      font-size: var(--text-m);
      color: var(--text-muted);
    }
    .pcard__new {
      margin-block-start: auto;
      margin-inline-start: calc(-1 * var(--space-2xs));
      padding-block: var(--space-xs);
    }
    .pcard:focus-within {
      border-color: var(--c);
    }
    @media (hover: hover) {
      .pcard:hover {
        border-color: var(--c);
      }
      .pcard__name:hover {
        opacity: 0.78;
      }
      .pcard__line:hover {
        background: var(--bg-hover);
        text-decoration: none;
      }
    }
  }
</style>
