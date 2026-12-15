<script lang="ts">
  /**
   * Project detail — /app/[workspace]/project/[slug]/ — the show's command
   * centre (ADR-349, block 3).
   *
   * The head (title, facts, «Falta») with the way to the
   * public sheet, then six tabs: Resumen · Bolos · Líneas · Equipo · Rider y
   * ficha · Público. Which tab is open is a fact of the URL (`?tab=`, or the
   * hash of a block: `$lib/project-tabs`). On a wide screen a context column
   * stands at the right: the open lines and the ways out to the lenses, cut
   * to this show.
   *
   * Shares the ['projects', { status: 'active' }] cache the shell warms, so
   * arriving from the home grid or ⌘K costs no extra fetch. Resolution is
   * slug + workspace — project slugs are only unique per workspace
   * (ADR-024), so slug alone could hit the wrong space's project.
   */

  import { docTitle } from '$lib/doc-title';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import type { Snippet } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { WIDE_QUERY } from '$lib/breakpoints';
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import Switch from '$lib/components/Switch.svelte';
  import { addToast } from '$lib/components/Toast.svelte';
  import {
    workspacesQueryOptions,
    activeProjectsQueryOptions,
    allLinesQueryOptions,
  } from '$lib/nav-queries';
  import RecordHead, { type RecordTool } from '$lib/components/RecordHead.svelte';
  import Button from '$lib/components/Button.svelte';
  import ShowBanner from '$lib/components/ShowBanner.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import BlockHead from '$lib/components/BlockHead.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import { spaceCrumb } from '$lib/record-crumbs';
  import CastPanel from '$lib/components/CastPanel.svelte';
  import { scrollWhenNamed } from '$lib/thread-reading.svelte';
  import ProjectIdentityPopover from '$lib/components/ProjectIdentityPopover.svelte';
  import RelationshipStub from '$lib/components/RelationshipStub.svelte';
  import { projectStepsQueryOptions } from '$lib/relation-stub';
  import MissingBand from '$lib/components/MissingBand.svelte';
  import { stepsDueBand } from '$lib/steps-due-band';
  import { lensOn } from '$lib/lenses.svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import StateBadge from '$lib/components/StateBadge.svelte';
  import YNotes from '$lib/components/YNotes.svelte';
  import { dayMonthYear, localDayISO, localeDayMonth, localeWeekdayShort, formatDay } from '$lib/datetime';
  import { LOCALE_TAG, appLocale, t, tradeFor } from '$lib/i18n';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { projectBolosQueryOptions } from '$lib/bolo-queries';
  import { booksHref } from '$lib/bolo-pick';
  import { fmtCurrency } from '$lib/money';
  import { boloLine, bolosBySala, orderBolos, projectFacts, type SalaGroup } from '$lib/sheet-mirror';
  import type { MoneyBolo } from '$lib/money';
  import MirrorRows, { type MirrorRow } from '$lib/components/MirrorRows.svelte';
  import ProjectAudience from '$lib/components/audience/ProjectAudience.svelte';
  import ProjectRiderSection from '$lib/components/ProjectRiderSection.svelte';
  import ProjectEditors from '$lib/components/ProjectEditors.svelte';
  import { canEditShow, projectEditorsQueryOptions, showsEditors } from '$lib/project-editors';
  import ProjectTabs, { type ProjectTabItem } from '$lib/components/project/ProjectTabs.svelte';
  import ProjectLines, { type ProjectLineRow } from '$lib/components/project/ProjectLines.svelte';
  import ProjectSide, { type ProjectShortcut } from '$lib/components/project/ProjectSide.svelte';
  import { useCreation } from '$lib/stores/creation.svelte';
  import {
    PROJECT_PANEL_ID,
    PROJECT_TABS,
    projectTabHref,
    projectTabId,
    projectTabOf,
    type ProjectTab,
  } from '$lib/project-tabs';

  const locale = appLocale();

  /** Project status in the viewer's language; an unknown value shows as itself. */
  function projectStatusLabel(status: string): string {
    if (status === 'draft') return t('project.status_draft', locale);
    if (status === 'active') return t('project.status_active', locale);
    if (status === 'archived') return t('project.status_archived', locale);
    return status;
  }

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());

  // Lines of this project — shares the ['lines','all'] cache the shell warms.
  const linesQuery = createQuery(allLinesQueryOptions());

  let workspaceSlug = $derived(page.params.workspace ?? '');
  let projectSlug = $derived(page.params.slug ?? '');

  let workspaceId = $derived(
    $workspacesQuery.data?.items.find((w) => w.slug === workspaceSlug)?.id ?? null,
  );
  let project = $derived(
    workspaceId
      ? ($projectsQuery.data?.items.find(
          (r) => r.slug === projectSlug && r.workspace_id === workspaceId,
        ) ?? null)
      : null,
  );

  let displayName = $derived(project?.name ?? projectSlug);

  // Address (ADR-349, block 3): the quick way back to Hoy, then Space ›
  // Shows › this one. The shows of a space are listed on its portada.
  let company = $derived(spaceCrumb($workspacesQuery.data?.items.find((w) => w.slug === workspaceSlug)?.name, workspaceSlug));
  let crumbs = $derived([
    { label: t('lens.desk', locale), href: '/app/today' },
    company,
    { label: t('hall.projects', locale), href: '/app/projects' },
    { label: displayName },
  ]);

  // 217 (ADR-328): «al aire libre», the show's; its performances follow unless they say otherwise.
  const queryClient = useQueryClient();
  // Who edits the show (229, ADR-334): Coordinació or Direcció on it, or the space's owner/admin. The database
  // says so (`project_editors`); the role in the space does not. Until it answers, nothing is offered.
  const editorsQuery = createQuery(ownedStore(() => projectEditorsQueryOptions(project?.id)));
  let canEditProject = $derived(canEditShow($editorsQuery.data));
  // The shared notes are a collaborative doc, a write channel: whoever reads the show without editing it
  // reads what the doc last wrote (`project.notes`), never a box that types into nothing (229).
  const notesQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['project-notes', project?.id ?? ''] as const,
      enabled: Boolean(project?.id) && $editorsQuery.data?.can_edit === false,
      meta: { persist: false },
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ project: { notes: string | null } }>(`/api/projects/${project!.id}`, signal),
    })),
  );
  let notesText = $derived($notesQuery.data?.project.notes?.trim() ?? '');
  const outdoorMutation = createMutation({
    mutationFn: (outdoor: boolean) => mutateJSON('PATCH', `/api/projects/${project!.id}`, { outdoor }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['performance'] });
    },
    onError: (err) => {
      addToast({
        tone: 'danger',
        title: t('edit.not_saved', locale),
        message: t('perf.try_again', locale, { error: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
      });
    },
  });
  let projectLoading = $derived(
    ($projectsQuery.isPending || $workspacesQuery.isPending) && !project,
  );

  // In ink, as every status (S1): archived goes faint.
  let statusTone = $derived.by<'faint' | 'neutral'>(() => (project && project.status === 'archived' ? 'faint' : 'neutral'));

  // Filter by resolved project id, not slug — slugs repeat across workspaces.
  let projectLines = $derived(
    project ? ($linesQuery.data?.items ?? []).filter((l) => l.project?.id === project.id) : [],
  );

  let siblings = $derived(
    workspaceId
      ? ($projectsQuery.data?.items ?? [])
          .filter((p) => p.workspace_id === workspaceId && p.id !== project?.id)
          .map((p) => ({
            id: p.id,
            initials: p.initials,
            slug: p.slug,
            name: p.name,
            accent: p.accent,
          }))
      : [],
  );

  // «Falta» (ADR-139 § 2): the project's conversations whose next step is
  // due, from a page in next-step order (the block below reads «lo que pide»),
  // read by the project's id: the slug repeats across spaces.
  const stubQuery = createQuery(ownedStore(() => projectStepsQueryOptions(project?.id ?? null)));
  let missingItems = $derived(
    project
      ? stepsDueBand($stubQuery.data?.items ?? [], {
          today: localDayISO(),
          total: $stubQuery.data?.total,
          workspaceSlug,
          moreHref: lensOn('conversations') ? `/app/conversations?scope=p:${project.id}` : null,
          locale,
        })
      : [],
  );

  // ── The mirror of the venue's record (ADR-177 § 4) ───────────────────
  // Its bolos with their fee, one row per venue, and the facts line with
  // money. The feed answers only who reads money here (`list_money_bolos`):
  // without it there are no rows and no line, as everywhere money hides.
  const today = localDayISO();
  const bolosQuery = createQuery(ownedStore(() => projectBolosQueryOptions(project?.id ?? '')));
  let projectBolos = $derived($bolosQuery.data?.items ?? []);

  /** One row per venue, its bolos under it: the same drawing in Bolos and in Resumen. */
  function mirrorRows(groups: SalaGroup<MoneyBolo>[]): MirrorRow[] {
    return groups.map((g, i) => ({
      key: g.conversationId ?? `venue-${i}`,
      href: g.conversationId ? `/app/${workspaceSlug}/conversation/${g.conversationId}` : null,
      title: g.name || t('perf.bolo_unnamed', locale),
      // A venue: the square with the drawing of a sala (ADR-324).
      mark: { kind: 'organization' as const, orgKind: 'theatre' },
      // A bolo lives in Cuentas, where the money is written (ADR-043).
      bolos: g.bolos.map((b) => boloLine(b, { locale, href: booksHref(b.project_id, { boloId: b.id }), where: b.city })),
    }));
  }

  let salaRows = $derived(mirrorRows(bolosBySala(projectBolos, today)));
  let boloCount = $derived(salaRows.reduce((n, r) => n + r.bolos.length, 0));

  // Resumen's bolos: the ones ahead, the nearest first (the mirror's own
  // order, cut where the past starts; a bolo with no day is not «ahead»).
  const NEXT_BOLOS = 3;
  let nextRows = $derived(
    mirrorRows(
      bolosBySala(
        orderBolos(projectBolos, today)
          .filter((b) => (b.last_performed_at ?? b.first_performed_at ?? '').slice(0, 10) >= today)
          .slice(0, NEXT_BOLOS),
        today,
      ),
    ),
  );

  // «3 por responder»: the conversations of the project whose turn is ours,
  // the lens's own filter, counted by the list's total.
  const oursQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['conversations', { project_ids: project?.id ?? null, turno: 'nuestro', limit: 1 }] as const,
      enabled: Boolean(project?.id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ total: number }>(
          `/api/conversations?${new URLSearchParams({ project_ids: project!.id, turno: 'nuestro', limit: '1' })}`,
          signal,
        ),
    })),
  );

  let factsLine = $derived.by<string[]>(() => {
    const f = projectFacts(projectBolos, today);
    const out: string[] = [];
    if (f.firmFunctions > 0) {
      out.push(
        f.firmFunctions === 1
          ? t('project.facts_functions_one', locale)
          : t('project.facts_functions', locale, { n: f.firmFunctions }),
      );
    }
    if (f.sold.length > 0) {
      out.push(t('project.facts_sold', locale, { amount: f.sold.map(([c, a]) => fmtCurrency(a, c, locale)).join(' + ') }));
    }
    if (f.next) {
      const tag = LOCALE_TAG[locale];
      const day = localDayISO(new Date(f.next.at));
      const when = [`${formatDay(day, { locale: tag })}`, f.next.city].filter(Boolean).join(' · ');
      out.push(t('project.facts_next', locale, { when }));
    }
    const ours = $oursQuery.data?.total ?? 0;
    if (ours > 0) out.push(t('project.facts_to_answer', locale, { n: ours }));
    return out;
  });

  function formatDate(iso: string | null): string {
    if (!iso) return '';
    return dayMonthYear(iso);
  }

  // ── Tabs (ADR-349, block 3) ─────────────────────────────────────────
  // The open tab is read from the URL and written to it: the bar replaces
  // the entry (Back leaves the page, it does not walk the tabs) and keeps
  // the scroll where it is.
  let tab = $derived(projectTabOf(page.url));

  function selectTab(next: ProjectTab) {
    if (next === tab) return;
    void goto(projectTabHref(page.url, next), { replaceState: true, noScroll: true, keepFocus: true });
  }

  /** A link to a tab from elsewhere in the page: it opens it and goes down to its panel. */
  const tabHref = (to: ProjectTab) => projectTabHref(page.url, to, { anchor: true });

  // A panel is drawn the first time its tab opens, and stays: a tab nobody
  // opens asks the network for nothing, and one left half-written (a rider's
  // form, its upload) is still there on the way back.
  const visited = new Set<ProjectTab>();
  let opened = $derived.by(() => {
    visited.add(tab);
    return new Set(visited);
  });

  // A link to a block (`#team` from the first day's list, `#publico`,
  // `#bolos`, `#rider`): its tab is open by the hash; the page goes down to
  // it once the project is drawn, which the browser cannot wait for.
  let panels = $state<Partial<Record<ProjectTab, HTMLElement>>>({});
  for (const id of PROJECT_TABS) scrollWhenNamed(`#${PROJECT_PANEL_ID[id]}`, () => (project ? panels[id] : undefined));

  // Its lines as the page lists them: the open ones first.
  let lineRows = $derived<ProjectLineRow[]>(
    projectLines
      .map((l) => ({
        id: l.id,
        name: l.name,
        kind: l.kind,
        status: l.status,
        href: `/app/${workspaceSlug}/project/${projectSlug}/line/${l.slug ?? l.id}`,
      }))
      .sort((a, b) => Number(a.status !== 'open') - Number(b.status !== 'open')),
  );
  let openLines = $derived(lineRows.filter((l) => l.status === 'open'));

  let tabItems = $derived<ProjectTabItem[]>([
    { id: 'resumen', label: t('project.tab_summary', locale) },
    { id: 'bolos', label: t('conversations.bolos', locale), count: boloCount },
    { id: 'lineas', label: t('project.lines', locale), count: lineRows.length },
    { id: 'equipo', label: t('project.tab_team', locale) },
    { id: 'rider', label: t('project.tab_rider', locale) },
    { id: 'publico', label: t('project.audience', locale) },
  ]);

  const creation = useCreation();
  function newLine() {
    if (project) creation.openLine({ workspaceId: project.workspace_id, projectId: project.id });
  }

  // The lenses cut to this show (`scope=p:<id>`, ADR-067). Cuentas only to
  // who reads money here: the bolos feed answers to nobody else.
  let plannerHref = $derived(project && lensOn('planner') ? `/app/planner?scope=p:${project.id}` : null);
  let shortcuts = $derived.by<ProjectShortcut[]>(() => {
    if (!project) return [];
    const out: ProjectShortcut[] = [];
    if (plannerHref) out.push({ id: 'planner', label: t('project.go_planner', locale), href: plannerHref });
    if (lensOn('conversations')) {
      out.push({ id: 'conversations', label: t('project.go_conversations', locale), href: `/app/conversations?scope=p:${project.id}` });
    }
    if (lensOn('books') && $bolosQuery.isSuccess) {
      out.push({ id: 'books', label: t('project.go_books', locale), href: booksHref(project.id) });
    }
    out.push({ id: 'rider', label: t('project.go_public', locale), href: tabHref('rider') });
    return out;
  });

  // «Ficha pública · Dossier», in the head: the public sheet and the rider
  // live in their tab.
  let headTools = $derived<RecordTool[]>(
    project ? [{ label: t('project.public_sheet', locale), href: tabHref('rider'), testid: 'project-public-link' }] : [],
  );

  // The context column stands at the right from the wide cut; under it the
  // page is one column and Resumen lists the open lines itself.
  const wide = new MediaQuery(WIDE_QUERY, true);
</script>

<svelte:head>
  <title>{docTitle(displayName)}</title>
</svelte:head>

<!-- A tab's panel: there from the start (its id is the block's address), its
     content drawn the first time the tab opens. -->
{#snippet panel(id: ProjectTab, body: Snippet)}
  <div
    class="project__panel"
    role="tabpanel"
    id={PROJECT_PANEL_ID[id]}
    aria-labelledby={projectTabId(id)}
    hidden={tab !== id}
    bind:this={panels[id]}
    data-testid={`project-panel-${id}`}
  >
    {#if opened.has(id)}{@render body()}{/if}
  </div>
{/snippet}

{#snippet resumen()}
  {#if project}
    <ShowBanner accent={accentVarFor(project)} seed={project.slug} variant="hero">
      <div class="project__cover">
        <span class="project__cover-kicker space-name">{company.label}</span>
        <p class="project__cover-title">{t('hall.project_tag', locale, undefined, tradeFor(project.workspace_id))}</p>
        {#if project.description}
          <p class="project__about" data-testid="project-description">{project.description}</p>
        {/if}
        {#if openLines.length > 0 || boloCount > 0}
          <p class="project__cover-meta">
            {#if boloCount > 0}<a href={tabHref('bolos')}>{boloCount === 1 ? t('books.pm_bolos_one', locale) : t('books.pm_bolos_many', locale, { n: boloCount })}</a>{/if}
            {#if openLines.length > 0}<a href={tabHref('lineas')}>{openLines.length === 1 ? t('projects.lines_one', locale) : t('projects.lines_many', locale, { n: openLines.length })}</a>{/if}
          </p>
        {/if}
      </div>
    </ShowBanner>
  {/if}

  {#if salaRows.length > 0}
    <!-- What comes next, at a glance; the whole list is the Bolos tab. -->
    <section class="project__block" aria-label={t('project.next_bolos', locale)} data-testid="project-next-bolos">
      <BlockHead title={t('project.next_bolos', locale)}>
        <a class="block-head__act" href={tabHref('bolos')} data-testid="project-bolos-all"
          >{t('project.bolos_all', locale, { n: boloCount })}</a
        >
      </BlockHead>
      {#if nextRows.length > 0}
        <MirrorRows rows={nextRows} />
      {:else}
        <EmptyLine text={t('project.bolos_none_next', locale)} />
      {/if}
    </section>
  {/if}

  {#if !wide.current && openLines.length > 0}
    <!-- One column: the open lines at hand here (the context column is at the foot). -->
    <section class="project__block" aria-label={t('project.lines_active', locale)} data-testid="project-quick-lines">
      <BlockHead title={t('project.lines_active', locale)} count={openLines.length}>
        <a class="block-head__act" href={tabHref('lineas')}>{t('project.lines_all', locale)}</a>
      </BlockHead>
      <ProjectLines lines={openLines} />
    </section>
  {/if}

  <div class="project__block">
    <RelationshipStub projectId={project?.id ?? null} {workspaceSlug} />
  </div>

  {#if project}
    <section class="project__block" aria-label={t('person.notes', locale)}>
      <BlockHead title={t('person.notes', locale)} />
      {#if canEditProject}
        <YNotes
          targetTable="project"
          targetId={project.id}
          placeholder={t('project.notes_ph', locale)}
        />
      {:else if $notesQuery.isSuccess}
        {#if notesText}
          <p class="project__notes-text" data-testid="project-notes-readonly">{notesText}</p>
        {:else}
          <EmptyLine text={t('project.notes_none', locale)} />
        {/if}
      {/if}
    </section>
  {/if}
{/snippet}

{#snippet bolos()}
  <!-- The mirror of the venue's projects: one row per venue, its bolos with their fee. -->
  <section class="project__block" aria-label={t('conversations.bolos', locale)} data-testid="project-bolos">
    <BlockHead title={t('conversations.bolos', locale)} count={boloCount > 0 ? boloCount : null}>
      {#if plannerHref}
        <a class="btn--secondary btn--xs" href={plannerHref} data-testid="project-bolos-planner"
          >{t('project.open_planner', locale)}</a
        >
      {/if}
    </BlockHead>
    {#if salaRows.length > 0}
      <MirrorRows rows={salaRows} />
    {:else if project && $bolosQuery.isPending}
      <EmptyLine text={t('desk.loading', locale)} busy />
    {:else}
      <EmptyLine text={t('project.bolos_empty', locale)} />
    {/if}
  </section>
{/snippet}

{#snippet lineas()}
  <section class="project__block" aria-label={t('project.lines', locale)}>
    <BlockHead title={t('project.lines', locale)} count={lineRows.length > 0 ? lineRows.length : null} concept="lines">
      <!-- 229 (ADR-334): a line is added by whoever edits the show. -->
      {#if canEditProject}
        <Button variant="secondary" size="xs" onclick={newLine}>+ {t('line.new_title', locale)}</Button>
      {/if}
    </BlockHead>
    {#if lineRows.length > 0}
      <ProjectLines lines={lineRows} testid="project-lines" />
    {:else}
      <EmptyLine text={t('project.no_lines', locale)} />
    {/if}
  </section>
{/snippet}

{#snippet equipo()}
  {#if project}
    <section class="project__block" aria-label={t('project.cast', locale)}>
      <BlockHead title={t('project.cast', locale)} />
      <CastPanel projectId={project.id} />
    </section>

    {#if showsEditors($editorsQuery.data)}
      <!-- «Quién lo edita» (229, ADR-334): Coordinació, Direcció, and the space's admins. -->
      <div class="project__block">
        <ProjectEditors projectId={project.id} projectName={project.name} {workspaceSlug} data={$editorsQuery.data} {locale} />
      </div>
    {/if}
  {/if}
{/snippet}

{#snippet rider()}
  {#if project}
    <!-- Rider maestro y ficha pública (tarea 199): versions, history and the revocable public link. -->
    <section class="project__block" aria-label={t('rider.title', locale)}>
      <BlockHead title={t('rider.title', locale)} />
      <!-- 217 (ADR-328): «al aire libre» is the show's technical fact; its performances follow unless they say otherwise. -->
      {#if canEditProject}
        <div class="project__outdoor" data-testid="project-outdoor">
          <Switch
            checked={project.outdoor ?? false}
            label={t('sun.outdoor', locale)}
            disabled={$outdoorMutation.isPending}
            onchange={(next) => $outdoorMutation.mutate(next)}
          />
          <span>{t('sun.outdoor', locale)}</span>
          {#if project.outdoor}<span class="project__outdoor-hint">{t('sun.outdoor_project_hint', locale)}</span>{/if}
        </div>
      {/if}
      <!-- Keyed: another show starts with a fresh form, never the last one's draft or upload. -->
      {#key project.id}
        <ProjectRiderSection projectId={project.id} workspaceId={project.workspace_id} {locale} />
      {/key}
    </section>
  {/if}
{/snippet}

{#snippet publico()}
  {#if project}
    <!-- Público (C9, ADR-269): its lists and invitations live with the show, not in Conversaciones. -->
    <section class="project__block" aria-label={t('project.audience', locale)}>
      <BlockHead title={t('project.audience', locale)} />
      <ProjectAudience
        project={{ id: project.id, workspace_id: project.workspace_id }}
        {workspaceSlug}
        workspaces={$workspacesQuery.data?.items ?? []}
        {locale}
      />
    </section>
  {/if}
{/snippet}

<article class="record project" aria-busy={projectLoading}>
  <RecordHead {crumbs} title={projectLoading ? '…' : displayName} tools={headTools}>
    {#snippet mark()}
      {#if project}<ProjectIdentityPopover {project} {siblings} size="30px" editable={canEditProject} />{/if}
    {/snippet}
    {#snippet facts()}
      {#if project}
        <StateBadge label={projectStatusLabel(project.status)} tone={statusTone} />
        {#if project.starts_on || project.ends_on}
          <span
            >{#if project.starts_on}{formatDate(project.starts_on)}{/if}{#if project.starts_on && project.ends_on}
              → {/if}{#if project.ends_on}{formatDate(project.ends_on)}{/if}</span
          >
        {/if}
        {#if project.outdoor}<span data-testid="project-fact-outdoor">{t('sun.outdoor', locale)}</span>{/if}
        <!-- «¿Cómo va la gira?» (ADR-177 § 4): the facts line with money. -->
        {#each factsLine as fact (fact)}<span data-testid="project-fact">{fact}</span>{/each}
      {/if}
    {/snippet}
    {#snippet band()}
      <MissingBand items={missingItems} {locale} />
    {/snippet}
  </RecordHead>
  <ProjectTabs tabs={tabItems} active={tab} label={t('project.tabs', locale)} onselect={selectTab} />

  <div class="project__body">
    <div class="project__main">
      {@render panel('resumen', resumen)}
      {@render panel('bolos', bolos)}
      {@render panel('lineas', lineas)}
      {@render panel('equipo', equipo)}
      {@render panel('rider', rider)}
      {@render panel('publico', publico)}
    </div>

    {#if project}
      <ProjectSide
        lines={wide.current ? openLines : null}
        linesHref={tabHref('lineas')}
        onnewline={canEditProject ? newLine : undefined}
        {shortcuts}
      />
    {/if}
  </div>
</article>

<style>
  @layer components {
    .project {
      gap: var(--space-m);
    }

    .project__cover {
      display: grid;
      gap: var(--space-xs);
      max-inline-size: min(38ch, 65%);
    }
    .project__cover-kicker {
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
    }
    .project__cover-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xxl);
      font-weight: 600;
      overflow-wrap: anywhere;
      letter-spacing: var(--tracking-display);
      line-height: 1.08;
      color: var(--heading-color);
    }
    .project__about {
      margin: 0;
      font-family: var(--font-sans);
      font-size: var(--text-s);
      line-height: 1.45;
      overflow-wrap: anywhere;
      color: var(--text-color);
    }
    .project__cover-meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs) var(--space-m);
      margin: var(--space-s) 0 0;
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
    }

    .project__cover-meta a {
      display: inline-flex;
      align-items: center;
      min-block-size: var(--control-size-xs);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      text-decoration: none;
    }
    .project__cover-meta a:hover {
      border-color: var(--text-muted);
    }

    /* Both columns start under the tabs. On a phone the shortcuts follow the panel. */
    .project__body {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      padding-block-start: var(--space-s);
      min-inline-size: 0;
    }

    @media (min-width: 64rem) {
      .project__body {
        display: grid;
        grid-template-columns: minmax(0, 1fr) min(35%, 22rem);
        column-gap: var(--space-xl);
        align-items: start;
      }
    }

    .project__main {
      min-inline-size: 0;
    }

    .project__panel {
      display: flex;
      flex-direction: column;
      gap: var(--space-l);
      /* A link to a block keeps the tab bar in sight above it. */
      scroll-margin-block-start: calc(
        var(--offset, 0px) + max(var(--control-size-m), var(--touch-target)) + var(--space-m) + var(--space-s)
      );
    }

    /* The class sets a display: a closed tab's panel is not drawn. */
    .project__panel[hidden] {
      display: none;
    }

    .project__block {
      display: flex;
      flex-direction: column;
      gap: var(--space-s);
      min-inline-size: 0;
    }

    .project__block :global(.mirror__bolo) {
      flex-wrap: wrap;
    }
    .project__block :global(.mirror__what) {
      flex-basis: 7em;
      overflow-wrap: anywhere;
    }
    .project__block :global(.mirror__amount) {
      margin-inline-start: auto;
    }

    .project__block + .project__block {
      padding-block-start: var(--space-m);
      border-block-start: var(--divider-light);
    }

    .project__notes-text {
      margin: 0;
      font-size: var(--text-s);
      line-height: var(--text-line-height);
      white-space: pre-wrap;
    }

    .project__outdoor {
      background: var(--bg-light);
      border-radius: var(--radius-l);
      padding: var(--space-s) var(--space-m);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-s);
    }

    .project__outdoor-hint {
      color: var(--text-muted);
      font-size: var(--text-s);
    }
  }
</style>
