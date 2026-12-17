<script lang="ts">
  /**
   * TargetPicker (ADR-068) — single-select entity picker for the task
   * composer's "where". Mirrors the ⌘K scope builder's navigation exactly
   * (CommandPalette): BROWSE the space → project → line tree (→ / chevron
   * drills in, ← / crumb goes back, ↑↓ move, ↵ / click picks), or TYPE to
   * filter flat across every level at once — where shows and conversations
   * also surface (they have no clean home in the container tree, so they are
   * reachable by name, not by browsing). Single-select: ↵ / click commits the
   * parent and closes; no staging, no Apply.
   *
   * Spaces / projects / lines come from the warm nav caches (['workspaces'] /
   * ['projects'] / ['lines']) — free. Shows and conversations are passed in by
   * the host that already has them loaded (the Desk), so no extra fetch fires.
   *
   * A popover, not a modal: the OWNER (TaskComposer) handles outside-click
   * close over the trigger+panel wrapper. This component owns keyboard,
   * drilling and selection only.
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { tick } from 'svelte';
  import {
    workspacesQueryOptions,
    activeProjectsQueryOptions,
    allLinesQueryOptions,
  } from '$lib/nav-queries';
  import { buildProjectIndex, buildLineIndex, type NavWorkspace } from '$lib/nav';
  import { parsePin } from '$lib/stores/pins.svelte';
  import { spaceName } from '$lib/utils/identity';
  import { lineKindLabel } from '$lib/utils/line-kind';
  import IdentityMark from './IdentityMark.svelte';
  import ScopeGlyph from '$lib/components/ScopeGlyph.svelte';
  import { t, voiceFor, type Locale } from '$lib/i18n';
  import { lineTarget, projectTarget } from '$lib/palette-create';
  import type { TaskTarget, TaskTargetKind } from '$lib/task';

  interface EntityLite {
    id: string;
    name: string;
    /** Its space, by id, when the host has it: the row's kind word speaks it. */
    workspaceId?: string | null;
  }
  interface Props {
    locale: Locale;
    performances?: EntityLite[];
    conversations?: EntityLite[];
    onselect: (target: TaskTarget) => void;
    onclose: () => void;
  }
  let { locale, performances = [], conversations = [], onselect, onclose }: Props = $props();

  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());
  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let projectIndex = $derived(buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []));
  let lineIndex = $derived(buildLineIndex(workspaces, $linesQuery.data?.items ?? []));

  let query = $state('');
  /** null = top level (spaces); `s:<slug>` = that space's projects;
      `p:<id>` = that project's lines. */
  let drill = $state<string | null>(null);
  let cur = $state(0);
  let inputEl = $state<HTMLInputElement | null>(null);

  /** The space browsed into speaks its trade (tarea 142); the top level and
      a flat search, across every space, speak the screen's voice. */
  let voice = $derived.by(() => {
    if (query.trim() || drill === null) return voiceFor(null);
    const { kind, key } = parsePin(drill);
    return voiceFor(kind === 'space' ? key : projectIndex.find((p) => p.id === key)?.workspaceId);
  });
  const tr = (key: string, params?: Record<string, string | number>) => t(key, locale, params, voice);

  interface Row {
    /** Its `workspaceId`, when known, is what the row's kind word speaks. */
    target: TaskTarget;
    /** secondary context (workspace / project name) */
    path?: string;
    /** drill token if this row has a deeper level, else null */
    drill: string | null;
  }
  interface Group {
    key: TaskTargetKind;
    header: string;
    rows: Row[];
  }

  function spaceRow(w: NavWorkspace, canDrill: boolean): Row {
    // Chokepoint: `name` is display only (the POST takes `id`), and it feeds the
    // row, its "Open …" aria-label and the composer's chosen-target pill.
    return {
      target: { kind: 'space', id: w.id, name: spaceName(w.name) },
      drill: canDrill ? `s:${w.slug}` : null,
    };
  }
  function projectRow(p: (typeof projectIndex)[number], canDrill: boolean, path: string): Row {
    return {
      target: projectTarget(p),
      path,
      drill: canDrill ? `p:${p.id}` : null,
    };
  }
  function lineRow(l: (typeof lineIndex)[number], path: string): Row {
    // A line wears its show's tile (ADR-324).
    return {
      target: lineTarget(l, projectIndex),
      path,
      drill: null,
    };
  }

  // Results: filter mode surfaces every level at once (including shows +
  // conversations, reachable by name); browse mode shows just the current
  // level's rows — the ⌘K model.
  let groups = $derived.by<Group[]>(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      const hit = (...s: (string | null | undefined)[]) =>
        s.some((x) => (x ?? '').toLowerCase().includes(q));
      const spaces = workspaces.filter((w) => hit(w.name, w.slug)).map((w) => spaceRow(w, false));
      const projects = projectIndex
        .filter((p) => hit(p.name, p.slug, p.workspaceName))
        .map((p) => projectRow(p, false, spaceName(p.workspaceName)));
      const lines = lineIndex
        .filter((l) => hit(l.name, l.projectName, l.kind))
        .map((l) => lineRow(l, l.projectName));
      const shows: Row[] = performances
        .filter((s) => hit(s.name))
        .map((s) => ({ target: { kind: 'performance', id: s.id, name: s.name, workspaceId: s.workspaceId }, drill: null }));
      const convs: Row[] = conversations
        .filter((c) => hit(c.name))
        .map((c) => ({ target: { kind: 'conversation', id: c.id, name: c.name }, drill: null }));
      return (
        [
          { key: 'space', header: tr('picker.spaces'), rows: spaces },
          { key: 'project', header: tr('picker.projects'), rows: projects },
          { key: 'line', header: tr('picker.lines'), rows: lines },
          { key: 'performance', header: tr('picker.performances'), rows: shows },
          { key: 'conversation', header: tr('picker.conversations'), rows: convs },
        ] as Group[]
      ).filter((g) => g.rows.length > 0);
    }
    if (drill === null) {
      return [
        { key: 'space', header: tr('picker.spaces'), rows: workspaces.map((w) => spaceRow(w, true)) },
      ];
    }
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      return [
        {
          key: 'project',
          header: tr('picker.projects'),
          rows: projectIndex.filter((p) => p.workspaceSlug === key).map((p) => projectRow(p, true, '')),
        },
      ];
    }
    return [
      {
        key: 'line',
        header: tr('picker.lines'),
        rows: lineIndex.filter((l) => l.projectId === key).map((l) => lineRow(l, '')),
      },
    ];
  });
  let flat = $derived(groups.flatMap((g) => g.rows));
  let offsets = $derived.by(() => {
    let acc = 0;
    return groups.map((g) => {
      const o = acc;
      acc += g.rows.length;
      return o;
    });
  });

  // Breadcrumb (All › space › project) — clickable, like ⌘K.
  let crumb = $derived.by<
    { label: string; up: string | null | ''; here: boolean; space?: boolean }[]
  >(() => {
    if (query.trim())
      return [
        { label: tr('picker.all'), up: '', here: false },
        { label: tr('picker.results'), up: null, here: true },
      ];
    if (drill === null) return [{ label: tr('picker.all'), up: null, here: true }];
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      const w = workspaces.find((x) => x.slug === key);
      return [
        { label: tr('picker.all'), up: '', here: false },
        { label: spaceName(w?.name ?? key), up: null, here: true, space: true },
      ];
    }
    const proj = projectIndex.find((p) => p.id === key);
    return [
      { label: tr('picker.all'), up: '', here: false },
      {
        label: spaceName(proj?.workspaceName ?? ''),
        up: proj ? `s:${proj.workspaceSlug}` : '',
        here: false,
        space: true,
      },
      { label: proj?.name ?? key, up: null, here: true },
    ];
  });

  const uid = $props.id();
  let activeId = $derived(flat[cur] ? `${uid}-opt-${cur}` : undefined);
  $effect(() => {
    const id = activeId;
    if (id) void tick().then(() => document.getElementById(id)?.scrollIntoView?.({ block: 'nearest' }));
  });
  $effect(() => {
    tick().then(() => inputEl?.focus());
  });
  // Keep the highlight in range as the level / filter changes.
  $effect(() => {
    if (cur > flat.length - 1) cur = Math.max(0, flat.length - 1);
  });

  function choose(r: Row | undefined) {
    if (r) onselect(r.target);
  }
  function goHome() {
    drill = null;
    query = '';
    cur = 0;
    tick().then(() => inputEl?.focus());
  }
  function drillTo(target: string) {
    drill = target;
    query = '';
    cur = 0;
    tick().then(() => inputEl?.focus());
  }
  /** Up one level: filter → tree, project's lines → its space, space → top. */
  function goBack() {
    if (query.trim()) {
      query = '';
      cur = 0;
      return;
    }
    if (drill === null) return;
    const { kind, key } = parsePin(drill);
    if (kind === 'space') {
      drill = null;
    } else {
      const proj = projectIndex.find((p) => p.id === key);
      drill = proj ? `s:${proj.workspaceSlug}` : null;
    }
    cur = 0;
    tick().then(() => inputEl?.focus());
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      cur = Math.max(0, Math.min(cur + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      cur = Math.max(cur - 1, 0);
    } else if (e.key === 'ArrowRight') {
      const r = flat[cur];
      const atEnd = !inputEl || inputEl.selectionStart === query.length;
      if (r?.drill && atEnd) {
        e.preventDefault();
        drillTo(r.drill);
      }
    } else if (e.key === 'ArrowLeft') {
      const atStart = inputEl && inputEl.selectionStart === 0 && inputEl.selectionEnd === 0;
      if (atStart && (query.trim() || drill !== null)) {
        e.preventDefault();
        goBack();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(flat[cur]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onclose();
    }
  }

  const kindLabel = (r: Row) =>
    r.target.kind === 'line'
      ? lineKindLabel(r.target.lineKind ?? '')
      : t(`picker.kind_${r.target.kind}`, locale, undefined, voiceFor(r.target.workspaceId));
</script>

<div class="tp" role="dialog" aria-label={tr('picker.aria')}>
  <div class="tp__search">
    <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="6.2" cy="6.2" r="4.2" />
      <path d="M9.4 9.4 12 12" />
    </svg>
    <input
      role="combobox"
      aria-expanded="true"
      aria-autocomplete="list"
      aria-controls="{uid}-list"
      aria-activedescendant={activeId}
      bind:this={inputEl}
      bind:value={query}
      type="text"
      placeholder={tr('shell.search')}
      aria-label={tr('picker.search')}
      oninput={() => {
        drill = null;
        cur = 0;
      }}
      onkeydown={onKey}
    />
  </div>

  {#if crumb.length > 1}
    <p class="tp__crumb">
      {#each crumb as c, i (i)}
        {#if i > 0}<span class="tp__crumb-sep" aria-hidden="true">›</span>{/if}
        {#if c.here}
          <span class:space-name={c.space}>{c.label}</span>
        {:else if c.up === ''}
          <button type="button" class="tp__crumb-link" class:space-name={c.space} onclick={goHome}>{c.label}</button>
        {:else if c.up}
          <button type="button" class="tp__crumb-link" class:space-name={c.space} onclick={() => c.up && drillTo(c.up)}>{c.label}</button>
        {:else}
          <span class:space-name={c.space}>{c.label}</span>
        {/if}
      {/each}
    </p>
  {/if}

  <div id="{uid}-list" class="tp__list" role="listbox" aria-label={tr('picker.aria')}>
    {#if flat.length === 0}
      <p class="tp__empty">{tr('picker.no_match')}</p>
    {/if}
    {#each groups as g, gi (g.key)}
      <p class="tp__group">{g.header}</p>
      {#each g.rows as r, i (r.target.kind + r.target.id)}
        {@const idx = offsets[gi] + i}
        <div class="tp__row" class:tp__row--on={idx === cur}>
          <button
            type="button"
            class="tp__main"
            role="option"
            id="{uid}-opt-{idx}"
            aria-selected={idx === cur}
            onmouseenter={() => (cur = idx)}
            onclick={() => choose(r)}
          >
            <span class="visually-hidden">{kindLabel(r)}</span>
            {#if r.target.kind === 'space'}
              {@const symbol = workspaces.find((w) => w.id === r.target.id)?.mark_url}
              {#if symbol}
                <IdentityMark variant="full" space={{ name: r.target.name, mark: symbol }}
                  name={r.target.name} size="var(--glyph)" decorative />
                <span class="visually-hidden">{r.target.name}</span>
              {:else}
                <span class="space-name">{r.target.name}</span>
              {/if}
            {:else if r.target.kind === 'project'}
              <IdentityMark variant="full" name={r.target.name} accent={r.target.accent}
                initials={r.target.initials} icon={r.target.icon} markMode={r.target.markMode}
                markUrl={r.target.markUrl} markStyle={r.target.markStyle} slug={r.target.slug}
                size="var(--glyph)" decorative />
              <span class="visually-hidden">{r.target.name}</span>
            {:else}
              {#if r.target.kind === 'line'}
                <ScopeGlyph kind="line" accent={r.target.accent} initials={r.target.initials}
                  icon={r.target.icon} markMode={r.target.markMode} markUrl={r.target.markUrl} markStyle={r.target.markStyle}
                  slug={r.target.slug} name={r.target.markName} lineKind={r.target.lineKind ?? ''} />
              {/if}
              <span>{r.target.name}</span>
            {/if}
            {#if r.path}<span class="tp__path">{r.path}</span>{/if}
          </button>
          {#if r.drill}
            <button
              type="button"
              class="tp__chev"
              aria-label={tr('create.open_target', { name: r.target.name })}
              onclick={() => r.drill && drillTo(r.drill)}
            >
              <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5" /></svg>
            </button>
          {/if}
        </div>
      {/each}
    {/each}
  </div>

  <!-- Keys only: not drawn without a keyboard (tarea 132). -->
  <div class="tp__foot keys">
    <span><b>↑↓</b> {tr('picker.hint_move')}</span>
    <span><b>→</b> {tr('picker.hint_in')}</span>
    <span><b>←</b> {tr('picker.hint_back')}</span>
    <span><b>↵</b> {tr('picker.hint_pick')}</span>
  </div>
</div>

<style>
  @layer components-overrides {
    .tp {
      --glyph: 1.5rem; /* same tile as the scope picker */
      --mark-name-ink: currentColor;
      --mark-name-gap: var(--space-s);
      position: absolute;
      inset-block-start: calc(100% + var(--space-xs));
      inset-inline-start: 0;
      z-index: var(--z-dropdown);
      inline-size: min(24rem, 100vw - 2 * var(--shell-gutter));
      background: var(--dialog-paper);
      color: var(--text-color);
      border: var(--line-hairline) solid var(--dialog-edge);
      border-radius: var(--radius-xl);
      box-shadow: var(--box-shadow-3);
      overflow: clip;
      font-size: var(--text-s);
    }
    /* A modal clips absolutely positioned panels. Let the chooser expand
       its flex item instead, with only the options scrolling. */
    :global(.dialog__body) :global(*):has(> .tp) {
      flex-basis: 100%;
      min-inline-size: 0;
    }
    :global(.dialog__body) .tp {
      position: static;
      inline-size: 100%;
      margin-block-start: var(--space-s);
      box-shadow: var(--box-shadow-1);
    }
    .tp__search, .tp__crumb, .tp__foot, .tp__row, .tp__main {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }
    .tp__search {
      padding: var(--space-xs) var(--space-m);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-muted);
    }
    .tp__search:focus-within {
      border-color: var(--border-color-dark);
    }
    .tp__search input {
      flex: 1;
      min-inline-size: 0;
      border: 0;
      outline: none;
      box-shadow: none;
      background: transparent;
      padding: 0;
      font: inherit;
      min-block-size: var(--pick-row);
      color: var(--heading-color);
    }
    .tp__search input::placeholder {
      color: var(--text-muted);
    }
    svg {
      inline-size: 1.25em;
      block-size: 1.25em;
    }
    .tp__group, .tp__crumb, .tp__foot {
      margin: 0;
      padding: var(--space-xs) var(--space-s);
      font-size: var(--text-xs);
      color: var(--text-muted);
      flex-wrap: wrap;
    }
    .tp__group {
      font-weight: 600;
    }
    .tp__list {
      max-block-size: min(32dvh, 16rem);
      padding: var(--space-xs);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .tp__row, .tp__main, .tp__chev, .tp__crumb-link {
      border-radius: var(--radius-m);
    }
    .tp__row--on {
      background: var(--bg-light);
    }
    .tp__main, .tp__chev, .tp__crumb-link {
      padding: 0 var(--space-s);
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-weight: 500;
      min-block-size: var(--pick-row);
      cursor: pointer;
      overflow-wrap: anywhere;
    }
    .tp__main {
      flex: 1;
      min-inline-size: 0;
      text-align: start;
      color: var(--heading-color);
    }
    /* The line cell matches the shared [class*="chip--"] rule. Keep the
       project icon at its natural size and the two halves together. */
    .tp :global(.mark__chip--line) {
      padding: 0;
    }
    .tp :global(.mark:has(> .mark__kind)) {
      gap: 0;
    }
    .tp__main :global(.sg) {
      min-inline-size: 0;
    }
    .tp__path {
      font-size: var(--text-xs);
      color: var(--text-muted);
      font-weight: 400;
    }
    .tp__chev {
      display: grid;
      place-items: center;
      min-inline-size: var(--touch-target);
    }
    @media (hover: hover) {
      .tp__chev:hover, .tp__crumb-link:hover {
        background: var(--bg-box-hover);
        color: var(--heading-color);
      }
    }
    .tp__empty {
      text-align: center;
      color: var(--text-muted);
    }
    .tp__foot {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      justify-content: space-evenly;
      padding-block: var(--space-s);
    }
    .tp__foot b {
      color: var(--heading-color);
      font-weight: 500;
    }
    @media (max-width: 47.999rem), (pointer: coarse) {
      .tp__search input {
        font-size: max(var(--text-m), var(--text-field-min));
      }
      .tp__foot {
        display: none;
      }
    }
  }
</style>
