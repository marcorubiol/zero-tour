<script lang="ts">
  /**
   * THE RAIL, HYBRID (ADR-349 § 1, Bloque 1). Beside the page from 48 rem,
   * the screen's whole height, in three parts:
   *   - its head, fixed: what you see (`ScopePicker`, the company and its
   *     shows), the time and the day in one quiet line (the way home, Hoy),
   *     the scope switcher, the sections, and the active projects.
   *     height while its answer lands;
   *   - its body, which scrolls: the sections (`LensSwitcher` as `rail`) and,
   *     under them, the active shows of what you see, each with its mark.
   *     The show you are in opens down to where you stand, Project › Line ›
   *     Performance (ADR-349 § 3, `$lib/shell-nav` railBranch); every other
   *     show stays one closed row;
   *   - its foot, fixed: Apuntes (with the notes still without a day) and
   *     you (`AccountMenu`, your face and your name, its menu up).
   * The big clock that took a column of its own left with ADR-349: the time
   * is a line of the head now. On a phone there is no rail (ADR-202 § 10).
   */
  import { onMount } from 'svelte';
  import { useCalm } from '$lib/stores/calm.svelte';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { appLocale, t } from '$lib/i18n';
  import BrandMark from '$lib/components/BrandMark.svelte';
  import ScopePicker from './ScopePicker.svelte';
  import AccountMenu from './AccountMenu.svelte';
  import SectionIcon from './SectionIcon.svelte';
  import LensSwitcher from '$lib/components/LensSwitcher.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import type { ScopeDoor } from '$lib/scope-door';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { unplacedNotesQueryOptions } from '$lib/notes-queries';
  import { allLinesQueryOptions } from '$lib/nav-queries';
  import { performancePageQuery } from '$lib/ahora-feeds.svelte';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { railBranch, railHere, type RailLeaf, type RailPerformance } from '$lib/shell-nav';
  import { tryUseCreation } from '$lib/stores/creation.svelte';

  interface Props {
    inSettings?: boolean;
    /** What you see: the selector's door and the nav caches. */
    door: ScopeDoor;
    workspaces: NavWorkspace[];
    projects: NavProject[];
    lines: NavLine[];
    onpick: (pins: string[]) => void;
    /** The active shows of what you see (`$lib/shell-nav` railProjects). */
    shows: { shown: NavProject[]; more: boolean };
    /** You, at the foot (see `AccountMenu`). */
    workspaceSlug: string;
    menuWorkspaceSlug: string;
    rememberWorkingScope: () => void;
    presence?: number | null;
  }

  let {
    inSettings = false,
    door,
    workspaces,
    projects,
    lines,
    onpick,
    shows,
    workspaceSlug,
    menuWorkspaceSlug,
    rememberWorkingScope,
    presence = null,
  }: Props = $props();

  const locale = appLocale();
  const calm = useCalm();
  const creation = tryUseCreation();

  const notesQuery = createQuery(unplacedNotesQueryOptions());
  let notesCount = $derived($notesQuery.data?.items.length ?? 0);

  // THE OPEN BRANCH (ADR-349 § 3). The address says the show and the line; a
  // performance's address says neither, its page's answer does. Both caches
  // are READ here, never asked (`enabled: false`): the frame asks the lines,
  // the page asks the performance (the same key, `performancePageQuery`), and
  // the rail draws what they brought, at no request of its own.
  let here = $derived(railHere(page.url.pathname));
  const linesCache = createQuery({ ...allLinesQueryOptions(), enabled: false });
  let openLineIds = $derived.by(() => {
    const items = $linesCache.data?.items;
    return items ? new Set(items.filter((l) => l.status === 'open').map((l) => l.id)) : null;
  });
  const performanceCache = createQuery(
    ownedStore(() => ({
      ...performancePageQuery<{ performance: RailPerformance }>(
        here?.kind === 'performance' ? here.workspaceSlug : '',
        here?.kind === 'performance' ? here.performanceSlug : '',
      ),
      enabled: false,
    })),
  );
  let branch = $derived(
    railBranch(here, calm.on ? projects : shows.shown, lines, {
      // A zero limit still keeps the current line and its performance.
      max: calm.on ? 0 : undefined,
      openLineIds,
      performance: here?.kind === 'performance' ? ($performanceCache.data?.performance ?? null) : null,
    }),
  );
  let visibleProjects = $derived(calm.on ? projects.filter((p) => p.id === branch?.projectId) : shows.shown);
  // Only ids are remembered for this browser tab. A remembered id never
  // grants visibility: lines always come from the current navigation cache.
  const expansionKey = 'zerotour.rail.expanded';
  let expanded = $state<string[]>([]);
  let collapsedPath = $state('');
  onMount(() => {
    try {
      const ids: unknown = JSON.parse(sessionStorage.getItem(expansionKey) ?? '[]');
      if (Array.isArray(ids)) expanded = ids.filter((id) => typeof id === 'string');
    } catch { /* Storage unavailable in this tab. */ }
  });
  function toggleLines(id: string, shown: boolean) {
    expanded = shown ? expanded.filter((item) => item !== id) : [...expanded, id];
    collapsedPath = shown && branch?.projectId === id ? page.url.pathname : '';
    try { sessionStorage.setItem(expansionKey, JSON.stringify(expanded)); } catch { /* Keep in memory. */ }
  }
  let onNotes = $derived(/^\/app\/notes\/?$/.test(page.url.pathname));
</script>

<!-- The performance on screen, the branch's last twig: its city and, quieter, its venue. -->
{#snippet leaf(f: RailLeaf)}
  <a class="rail__twig is-on" href={f.href} aria-current="page">
    <span class="rail__twig-name">{f.label ?? t('perf.label', locale)}</span>
    {#if f.detail}<span class="rail__twig-detail">{f.detail}</span>{/if}
  </a>
{/snippet}

<aside id="shell-rail" class="rail" aria-label={t('shell.rail_aria', locale)}>
  <div class="rail__head">
    <div class="rail__brand">
      <BrandMark href="/app/today" size="s" />
    </div>
    <div class="rail__pick">
      <ScopePicker {door} {workspaces} {projects} {lines} {onpick} />
    </div>
  </div>

  <div class="rail__body">
    <LensSwitcher variant="rail" />

    {#if visibleProjects.length > 0}
      <section class="rail__shows" aria-labelledby={calm.on ? undefined : 'rail-shows-h'}>
        {#if !calm.on}
          <h2 class="rail__h" id="rail-shows-h">{t('nav.active_projects', locale)}</h2>
        {/if}
        <ul class="rail__list" role="list">
          {#each visibleProjects as p (p.id)}
            {@const open = branch?.projectId === p.id ? branch : null}
            {@const tree = open ?? (calm.on ? null : railBranch(
              { kind: 'project', workspaceSlug: p.workspaceSlug, projectSlug: p.slug }, [p], lines, { openLineIds }
            ))}
            {@const hasLines = tree && (tree.lines.length > 0 || tree.performance)}
            {@const unfolded = Boolean(open && collapsedPath !== page.url.pathname) || expanded.includes(p.id)}
            <li>
              <div class="rail__show-row">
                {#if hasLines && !calm.on}
                  <button
                    class="rail__toggle"
                    type="button"
                    aria-label={`${t('project.lines', locale)} · ${p.name}`}
                    aria-expanded={unfolded}
                    onclick={() => toggleLines(p.id, unfolded)}
                  >
                    <svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
                  </button>
                {/if}
                <a
                  class="rail__show"
                  class:is-on={open?.here}
                  class:is-open={open && !open.here}
                  href="/app/{p.workspaceSlug}/project/{p.slug}"
                  aria-current={open ? (open.here ? 'page' : 'true') : undefined}
                >
                  <IdentityMark decorative accent={p.mark?.accent ?? p.accent} initials={p.mark?.initials} icon={p.mark?.icon} markMode={p.mark?.markMode} markUrl={p.mark?.markUrl} markStyle={p.mark?.markStyle} slug={p.slug} name={p.name} size="1.5rem" />
                  <span class="rail__show-name">{p.name}</span>
                </a>
                {#if p.canEdit && creation}
                  <button
                    type="button"
                    class="rail__show-edit"
                    aria-label={`${t('project.edit_title', locale)}: ${p.name}`}
                    title={t('project.edit_title', locale)}
                    data-testid="rail-project-edit"
                    onclick={() => creation.openEditProject(p.id)}
                  >
                    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" />
                    </svg>
                  </button>
                {/if}
              </div>
              {#if tree && hasLines && unfolded}
                <ul class="rail__branch" role="list" aria-label={t('project.lines', locale)} data-testid="rail-branch">
                  {#each tree.lines as l (l.id)}
                    <li>
                      <a
                        class="rail__twig"
                        class:is-on={l.here}
                        class:is-open={l.performance}
                        href={l.href}
                        aria-current={l.here ? 'page' : l.performance ? 'true' : undefined}
                      >
                        <span class="rail__twig-name">{l.name}</span>
                      </a>
                      {#if l.performance}
                        <ul class="rail__branch rail__branch--in" role="list">
                          <li>{@render leaf(l.performance)}</li>
                        </ul>
                      {/if}
                    </li>
                  {/each}
                  {#if tree.performance}
                    <li>{@render leaf(tree.performance)}</li>
                  {/if}
                  {#if !calm.on && tree.moreHref}
                    <li><a class="rail__all" href={tree.moreHref}>{t('project.lines_all', locale)}</a></li>
                  {/if}
                </ul>
              {/if}
            </li>
          {/each}
        </ul>
        {#if !calm.on && shows.more}
          <a class="rail__all" href="/app/projects">{t('nav.see_all', locale)}</a>
        {/if}
      </section>
    {/if}
  </div>

  <div class="rail__foot">
    <a class="rail__notes" class:is-on={onNotes} href="/app/notes" aria-current={onNotes ? 'page' : undefined}>
      <SectionIcon id="notes" />
      <span class="rail__notes-word">{t('nav.notes', locale)}</span>
      {#if notesCount > 0}
        <span class="rail__count" aria-label={t('nav.notes_unplaced', locale, { n: notesCount })}>{notesCount}</span>
      {/if}
    </a>
    <AccountMenu {workspaceSlug} {menuWorkspaceSlug} inSettings={inSettings} {rememberWorkingScope} {presence} direction="up" named />
  </div>
</aside>

<style>
  @layer components-overrides {
    .rail {
      inline-size: var(--rail-width);
      display: flex;
      flex-direction: column;
      min-block-size: 0;
    }
    /* Only where there is room for it: on a phone there is no rail. */
    @media (max-width: 47.999rem) {
      .rail {
        display: none;
      }
    }
    @media (min-width: 48rem) {
      .rail {
        grid-column: 1;
        grid-row: 1 / -1;
        position: sticky;
        inset-block-start: 0;
        align-self: start;
        z-index: var(--z-sticky);
        block-size: 100vh;
        block-size: 100dvh;
        border-inline-end: var(--line-hairline) solid var(--border-color-light);
        background: var(--bg-light);
      }
    }

    .rail__head {
      flex: none;
      display: grid;
      gap: var(--space-s);
      padding: var(--space-m) var(--space-s) var(--space-xs);
    }
    .rail__brand {
      display: flex;
      align-items: center;
      padding-inline: var(--space-xs);
    }
    /* What you see, at the rail's width: the tour's title gives way first. */
    .rail__pick {
      --shell-field-size: var(--control-size-m);
      --scope-title-max: 8.5rem;
      display: flex;
      min-inline-size: 0;
    }
    .rail__pick :global(.menu-wrapper) {
      display: flex;
      min-inline-size: 0;
      inline-size: 100%;
    }

    .rail__body {
      flex: 1 1 auto;
      min-block-size: 0;
      min-inline-size: 0;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: contain;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: var(--space-l);
      padding-block: var(--space-s) var(--space-m);
      padding-inline: var(--space-s);
    }

    .rail__shows {
      --mark: 1.5rem;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--space-2xs);
    }
    .rail__h {
      margin: 0;
      padding-inline: var(--space-s);
      padding-block-end: var(--space-xs);
      font-family: var(--font-sans);
      font-size: var(--text-xs);
      font-weight: 500;
      letter-spacing: var(--tracking-l);
      line-height: 1.4;
      text-transform: uppercase;
      color: var(--text-faint);
    }
    .rail__list {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--space-2xs);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .rail__show-row {
      position: relative;
      display: flex;
      align-items: center;
      min-inline-size: 0;
    }
    .rail__toggle {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: var(--control-size-xs);
      min-block-size: var(--touch-target);
      color: var(--text-muted);
      background: transparent;
      border: none;
      border-radius: var(--radius-s);
      padding: 0;
      cursor: pointer;
    }
    .rail__toggle[aria-expanded='true'] svg { transform: rotate(90deg); }
    @media (hover: hover) {
      .rail__toggle:hover { background: var(--bg-box-hover); }
    }
    .rail__show-row:not(:has(.rail__toggle)) .rail__show { padding-inline-start: calc(var(--control-size-xs) + var(--space-2xs)); }
    .rail__show-row:has(.rail__toggle) .rail__show { padding-inline-start: var(--space-2xs); }
    .rail__show {
      flex: 1 1 auto;
      display: flex;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      min-block-size: max(2.5rem, var(--touch-target));
      padding-inline: var(--space-s);
      border-radius: var(--radius-m);
      color: var(--text-muted);
      font-size: var(--text-s);
      text-decoration: none;
      transition:
        background var(--transition),
        color var(--transition);
    }
    /* Room for the pencil only while it shows: reserved at rest, it cut the
       name short with the rail's width free. */
    .rail__show-row:has(:focus-visible):has(.rail__show-edit) .rail__show {
      padding-inline-end: calc(var(--control-size-xs) + var(--space-s));
    }
    @media (hover: hover) {
      .rail__show-row:hover:has(.rail__show-edit) .rail__show {
        padding-inline-end: calc(var(--control-size-xs) + var(--space-s));
      }
    }
    .rail__show-edit {
      position: absolute;
      inset-inline-end: var(--space-xs);
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-xs);
      block-size: var(--control-size-xs);
      padding: 0;
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      color: var(--text-muted);
      opacity: 0;
      cursor: pointer;
      transition:
        opacity var(--transition),
        background var(--transition),
        color var(--transition);
    }
    .rail__show-edit svg {
      inline-size: 0.85rem;
      block-size: 0.85rem;
    }
    @media (hover: none) {
      .rail__show-edit { opacity: 1; }
      .rail__show-row:has(.rail__show-edit) .rail__show {
        padding-inline-end: calc(var(--control-size-xs) + var(--space-s));
      }
    }
    @media (hover: hover) and (pointer: fine) {
      .rail__show-row:not(:hover, :has(:focus-visible)) .rail__show-edit { pointer-events: none; }
    }
    .rail__show-row:has(:focus-visible) .rail__show-edit,
    .rail__show-edit:focus-visible {
      opacity: 1;
    }
    .rail__show-edit:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .rail__show :global(.mark) {
      flex: none;
    }
    .rail__show-name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .rail__show.is-on,
    .rail__twig.is-on {
      background: var(--bg-box-hover);
      color: var(--heading-color);
      font-weight: 600;
    }
    /* The way down to where you are: named, not filled. One row is filled, the
       page itself. */
    .rail__show.is-open,
    .rail__twig.is-open {
      color: var(--heading-color);
      font-weight: 500;
    }

    /* Centre the branch on the square mark and align its labels with the show. */
    .rail__branch {
      --_half-mark: calc(var(--mark) / 2);
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-inline-size: 0;
      gap: var(--line-hairline);
      margin: 0;
      margin-block: var(--space-2xs) var(--space-xs);
      margin-inline-start: calc(var(--control-size-xs) + var(--space-2xs) + var(--_half-mark));
      padding: 0;
      padding-inline-start: calc(var(--_half-mark) - var(--line-hairline));
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
      list-style: none;
    }
    /* The performance, under its line: one step further in. */
    .rail__branch--in {
      margin-block: var(--line-hairline) 0;
      margin-inline-start: var(--space-s);
      padding-inline-start: var(--space-xs);
    }
    .rail__twig {
      display: flex;
      align-items: baseline;
      gap: var(--space-xs);
      min-inline-size: 0;
      min-block-size: max(1.75rem, var(--touch-target));
      padding-block: var(--space-xs);
      padding-inline: var(--space-s);
      border-radius: var(--radius-m);
      color: var(--text-muted);
      font-size: var(--text-s);
      line-height: 1.3;
      text-decoration: none;
      transition:
        background var(--transition),
        color var(--transition);
    }
    .rail__twig-name,
    .rail__twig-detail {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* The city keeps its room; the venue gives way first. */
    .rail__twig-name {
      flex: 0 1 auto;
    }
    .rail__twig-detail {
      flex: 1 100 0;
      color: var(--text-muted);
      font-size: var(--text-xs);
      font-weight: 400;
    }
    .rail__branch .rail__all {
      display: block;
    }
    .rail__all {
      justify-self: start;
      padding-block: var(--space-xs);
      padding-inline: var(--space-s);
      color: var(--text-muted);
      font-size: var(--text-xs);
      text-decoration: none;
    }
    @media (hover: hover) {
      .rail__show:hover,
      .rail__show-row:hover .rail__show,
      .rail__twig:hover,
      .rail__notes:hover {
        background: var(--bg-hover);
        color: var(--text-color);
      }
      .rail__show-row:hover .rail__show-edit {
        opacity: 1;
      }
      .rail__show-edit:hover {
        background: var(--bg-box-hover);
        color: var(--heading-color);
      }
      .rail__all:hover {
        color: var(--text-color);
      }
    }

    .rail__foot {
      flex: none;
      display: grid;
      gap: var(--space-2xs);
      padding-block: var(--space-s);
      padding-inline: var(--space-s);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .rail__foot :global(.menu-wrapper) {
      display: flex;
      min-inline-size: 0;
    }
    .rail__notes {
      display: flex;
      margin-block-end: var(--space-xs);
      background: var(--bg-light);
      justify-content: flex-start;
      align-items: center;
      gap: var(--space-s);
      min-block-size: max(2.25rem, var(--touch-target));
      padding-inline: var(--space-s);
      border-radius: var(--radius-m);
      color: var(--text-muted);
      font-size: var(--text-s);
      text-decoration: none;
      transition:
        background var(--transition),
        color var(--transition);
    }
    .rail__notes.is-on {
      background: var(--bg-box);
      color: var(--heading-color);
      font-weight: 500;
    }
    .rail__notes-word {
      flex: 0 1 auto;
      min-inline-size: 0;
    }
    .rail__count {
      margin-inline-start: auto;
      flex: none;
      min-inline-size: 1.25rem;
      padding-inline: var(--space-xs);
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-color);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      line-height: 1.6;
      text-align: center;
    }
    .rail__show:focus-visible,
    .rail__twig:focus-visible,
    .rail__notes:focus-visible,
    .rail__all:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: calc(-1 * var(--focus-width));
    }
  }
</style>
