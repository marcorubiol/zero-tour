<script lang="ts">
  /**
   * THE SELECTOR AT THE TOP (S10, ADR-281): «cia demo · Todo ▾», the first
   * thing in the frame's bar on every page of /app. It says which company you
   * are in and what of it you see, and changes it: Todo, each show with its
   * tours under it, and Personal. The four lenses follow it, creating takes
   * its space and Ajustes opens it (the layout reads the same pins).
   *
   * The rows come from `$lib/scope-picker`. A combination it does not hold
   * (a person, two shows, built with «Ver solo…» in the palette) is said in
   * the trigger and checked at the top of the list.
   *
   * The rail names the selection. A company heads its projects in type,
   * with its own symbol when available. The compact bar keeps the project glyph and
   * the full accessible name, plus the company symbol when available.
   */
  import { lineKindSvg } from '$lib/utils/line-kind';
  import Menu from '$lib/components/Menu.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import { scopePillLabel, type ScopeDoor } from '$lib/scope-door';
  import { pickPins, pickedRow, pickerRows, pickerTrigger, type PickerRow } from '$lib/scope-picker';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { appLocale, t } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';
  import { managesSpaceIn } from '$lib/workspace-role';
  import { tryUseCreation } from '$lib/stores/creation.svelte';

  interface Props {
    door: ScopeDoor;
    workspaces: NavWorkspace[];
    projects: NavProject[];
    lines: NavLine[];
    /** Choosing a row: the layout sets the pins (and remembers the old ones). */
    onpick: (pins: string[]) => void;
    /** The phone's top bar: the cells alone, the group named in the menu. */
    compact?: boolean;
  }

  let { door, workspaces, projects, lines, onpick, compact = false }: Props = $props();

  const pins = usePins();
  const locale = appLocale();
  const creation = tryUseCreation();

  let rows = $derived(pickerRows(workspaces, projects, lines));
  let picked = $derived(pickedRow(rows, pins.pins, workspaces, projects));
  let custom = $derived(picked ? '' : (scopePillLabel(pins.pins, door.tokenLabel) ?? ''));
  let head = $derived(pickerTrigger(pins.pins, workspaces, projects, lines, custom));
  let what = $derived(head.all ? t('scope.all', locale) : head.what || t('scope.personal', locale));
  let name = $derived(head.company ? `${head.company} · ${what}` : what);
  let spoken = $derived(head.company ? `${head.company}, ${what}` : what);

  let companyOnly = $derived(head.all && head.company && picked?.kind === 'space');
  // Keep the chosen show/space legible on phones too (never an unlabeled 16px square).
  let words = $derived(true);
  // A company's symbol (ADR-327), by the name the trigger says and by a row's space.
  let symbolByName = $derived(new Map(workspaces.map((w) => [spaceName(w.name), w.mark_url ?? null])));
  let symbolById = $derived(new Map(workspaces.map((w) => [w.id, w.mark_url ?? null])));
  let workspaceById = $derived(new Map(workspaces.map((w) => [w.id, w])));

  function rowLabel(r: PickerRow): string {
    if (r.kind === 'all') return t('scope.all', locale);
    if (r.kind === 'personal' && !r.label) return t('scope.personal', locale);
    return r.label;
  }
</script>

{#snippet layers()}
  <svg class="pick__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="m2 7 10-5 10 5-10 5z" fill="currentColor" fill-opacity=".12" />
    <path d="m2 12 10 5 10-5M2 17l10 5 10-5" />
  </svg>
{/snippet}

{#snippet check()}
  <svg class="pick__check" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10 4 4 8-9" /></svg>
{/snippet}

<Menu
  align="start"
  direction="down"
  label={t('scope.picker_aria', locale, { scope: spoken })}
  triggerClass={compact ? 'pick pick--compact hit' : 'pick hit'}
  triggerAttrs={{
    title: compact ? undefined : name,
    'data-scoped': pins.pins.length > 0 ? '' : undefined,
  }}
>
  {#snippet trigger()}
    {#if head.marks.length}<IdentityMark
        variant={words ? 'full' : 'compact'}
        {...head.marks[0]}
        name={words ? what : head.marks[0]?.name}
        also={head.marks.slice(1)}
        space={head.company ? { name: head.company, mark: symbolByName.get(head.company) } : null}
        size="var(--scope-mark)"
        decorative
      />{#if !words && head.rest > 0}<span class="pick__rest" aria-hidden="true">+{head.rest}</span>{/if}
    {:else}
      {#if head.company}
        <IdentityMark space={{ name: head.company, mark: symbolByName.get(head.company) }} size="var(--scope-mark)" decorative />
      {:else}
        {@render layers()}
      {/if}
      <span class="pick__what space-name">{companyOnly ? head.company : what}</span>
    {/if}
    <svg class="pick__caret" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m5 7.5 5 5 5-5" />
    </svg>
  {/snippet}
  {#snippet children({ close })}
    <li role="none" class="pick__bar">
      <button
        type="button"
        role="menuitemradio"
        aria-checked={picked?.kind === 'all'}
        class="menu__item pick__row pick__row--all"
        onclick={() => { close(); if (pins.pins.length) onpick([]); }}
      >
        {@render layers()}
        <span class="pick__name">{t('scope.all', locale)}</span>
        {#if picked?.kind === 'all'}{@render check()}{/if}
      </button>
      <button
        type="button"
        role="menuitem"
        class="menu__item pick__row pick__more"
        aria-label={t('scope.more', locale)}
        onclick={() => {
          close(false);
          door.openPalette();
        }}>
        <svg class="pick__icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M1.75 2.75h12.5L9.5 8.5v4l-3 1V8.5Z" />
        </svg>
        <span class="pick__name">{t('scope.more', locale)}</span>
        <svg class="pick__caret" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg>
      </button>
    </li>
    <li role="none" class="pick__scroll">
      <ul role="group" aria-label={t('scope.group_what', locale)}>
    {#if !picked}
      <li role="none">
        <button
          type="button"
          role="menuitemradio"
          aria-checked="true"
          class="menu__item pick__row pick__row--on"
          onclick={() => close()}
        >
          <span class="pick__name">{custom}</span>
          {@render check()}
        </button>
      </li>
    {/if}
    {#each rows.slice(1) as r, i (r.key)}
      {@const on = picked?.key === r.key}
      <!-- A rule between companies, and before your own spaces. -->
      {#if r.kind === 'space' || (r.kind === 'personal' && rows[i]?.kind !== 'personal')}
        <li role="separator" class="pick__sep"></li>
      {/if}
      {@const rowSpace = (r.kind === 'space' || r.kind === 'personal') && r.spaceId ? workspaceById.get(r.spaceId) : null}
      {@const canEditSpace = Boolean(rowSpace && creation && managesSpaceIn(rowSpace))}
      <li role="none" class:pick__space-item={Boolean(rowSpace)}>
        <button
          type="button"
          role="menuitemradio"
          aria-checked={on}
          class="menu__item pick__row pick__row--{r.level}"
          class:pick__row--space={r.kind === 'space'}
          class:pick__row--all={r.kind === 'all'}
          class:pick__row--on={on}
          onclick={() => {
            close();
            const next = pickPins(r, picked, pins.pins);
            if (next) onpick(next);
          }}
        >
          {#if r.kind === 'space'}
            {@const symbol = r.spaceId ? symbolById.get(r.spaceId) : null}
            <IdentityMark space={{ name: r.label, mark: symbol }} size="var(--scope-mark)" decorative />
            <span class="pick__name space-name">{r.label}</span>
          {:else if r.kind === 'project'}
            <span class="pick__name"
              ><IdentityMark variant="full" {...r.mark} size="var(--pick-icon)" decorative /><span class="visually-hidden">{r.label}</span></span
            >
          {:else}
            {#if r.kind === 'all'}{@render layers()}
            {:else if r.kind === 'line'}
              <span class="pick__route">{@render lineKindSvg('tour')()}</span>
            {/if}
            <span class="pick__name">{rowLabel(r)}</span>
          {/if}
          {#if on}{@render check()}{/if}
        </button>
        {#if rowSpace}
          <a
            role="menuitem"
            class="pick__visit"
            href="/app/{rowSpace.slug}"
            aria-label={t('project.open_company', locale, { name: rowLabel(r) })}
            title={t('project.open_company', locale, { name: rowLabel(r) })}
            onclick={() => close(false)}
          >
            <svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10m-5-5 5 5-5 5"/></svg>
          </a>
        {/if}
        {#if canEditSpace && rowSpace && creation}
          <button
            type="button"
            role="menuitem"
            class="pick__edit hit"
            aria-label={`${t('workspace.edit_title', locale)}: ${r.label}`}
            title={t('workspace.edit_title', locale)}
            data-testid="scope-space-edit"
            onclick={() => {
              close(false);
              creation.openEditWorkspace(rowSpace.id);
            }}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" />
            </svg>
          </button>
        {/if}
      </li>
    {/each}
      </ul>
    </li>
  {/snippet}
</Menu>

<style>
  @layer components-overrides {
    :global(.pick) {
      --mark-name-ink: currentColor;
      --mark-name-max: var(--scope-title-max);
      --mark-name-gap: var(--space-s);
      display: inline-flex;
      align-items: center;
      gap: var(--space-s);
      max-inline-size: 100%;
      min-inline-size: 0;
      inline-size: 100%;
      min-block-size: max(var(--touch-target), var(--space-xl));
      padding-inline: var(--space-m) var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      box-shadow: var(--box-shadow-1);
      color: var(--heading-color);
      font: inherit;
      font-size: var(--text-s);
      font-weight: 600;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }
    :global(.pick.pick--compact) {
      inline-size: auto;
      min-block-size: var(--control-size-s);
      padding-inline: var(--space-xs);
      gap: var(--space-2xs);
    }
    @media (max-width: 47.999rem) {
      :global(.pick.pick--compact) {
        --mark-name-max: min(44vw, 11rem);
        min-block-size: var(--shell-field-size, var(--control-size-s));
        max-inline-size: min(56vw, 14rem);
        padding-inline: var(--space-s) var(--space-xs);
        gap: var(--space-2xs);
        border-color: var(--border-color-dark);
        border-radius: var(--radius-circle);
        box-shadow: none;
      }
    }
    :global(.pick--compact) .pick__icon {
      display: none;
    }
    :global(.pick[aria-expanded='true']) {
      border-color: var(--border-color-dark);
    }
    :global(.pick:focus-visible) {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .pick__what, .pick__name {
      text-align: start;
      min-inline-size: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pick__name, .pick__name :global(.mark) {
      max-inline-size: 100%;
    }
    .pick__row--on .pick__name, .pick__row--on :global(.mark__name) {
      white-space: normal;
      overflow-wrap: anywhere;
    }
    svg {
      flex: none;
      inline-size: 1.25em;
      block-size: 1.25em;
    }
    .pick__route {
      display: grid;
      flex: none;
      font-size: 1.25em;
    }
    .pick__icon {
      inline-size: 1.4em;
      block-size: 1.4em;
    }
    :global(.pick[aria-expanded='true'] > .pick__caret) {
      transform: rotate(180deg);
    }
    .pick__caret, .pick__check {
      margin-inline-start: auto;
    }
    .pick__caret, .pick__route {
      color: var(--text-muted);
    }
    .pick__bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex: none;
      gap: var(--space-xs);
      border-block-end: var(--divider-light);
    }
    .pick__bar > button { inline-size: auto; min-inline-size: 0; }
    .pick__bar .pick__row--all { flex: none; }
    .pick__bar .pick__more .pick__name { white-space: normal; overflow-wrap: anywhere; }
    .pick__scroll {
      overflow-y: auto;
      overscroll-behavior: contain;
      position: relative;
      min-block-size: 0;
    }
    .pick__scroll > ul { margin: 0; padding: 0; }
    .pick__scroll .pick__sep:first-child { display: none; }
    @media (hover: hover) {
      .pick__space-item:not(:hover, :has(:focus-visible)) .pick__edit { opacity: 0; pointer-events: none; }
    }
    :global(.menu:has(.pick__row)) {
      --pick-icon: 1.5rem; /* project glyph in the switcher */
      --mark-name-gap: var(--space-s);
      --mark-name-ink: currentColor;
      gap: 0;
      padding: var(--space-s);
      inline-size: min(21rem, 100vw - 2 * var(--shell-gutter));
      max-block-size: calc(100dvh - var(--header-height) - var(--space-xxl));
      overflow-y: auto;
      overscroll-behavior: contain;
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
      border-color: var(--border-color-light);
      box-shadow: var(--box-shadow-3);
    }
    .pick__row {
      gap: var(--space-s);
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding: var(--space-xs) var(--space-s);
      font-weight: 500;
      border-radius: var(--radius-m);
    }
    .pick__row--space, .pick__row--all {
      font-size: var(--text-m);
      font-weight: 600;
      letter-spacing: var(--heading-letter-spacing);
      color: var(--heading-color);
    }
    .pick__row--2 {
      padding-inline-start: calc(2 * var(--space-s) + var(--pick-icon));
      color: var(--text-muted);
      font-weight: 400;
      min-block-size: var(--pick-row);
    }
    :global(.menu) .pick__sep {
      margin: var(--space-s) var(--space-s) var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .pick__more {
      min-block-size: max(var(--touch-target), var(--control-size-m));
    }
    .pick__row--on, .pick__row--on:focus-visible {
      color: var(--heading-color);
      background: var(--bg-light);
      font-weight: 600;
    }
    .pick__space-item {
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .pick__space-item > .pick__row {
      flex: 1 1 auto;
      min-inline-size: 0;
    }
    .pick__edit, .pick__visit {
      flex: none;
      display: inline-grid;
      place-items: center;
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      padding: 0;
      border: 0;
      border-radius: var(--radius-m);
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .pick__edit svg {
      inline-size: 0.9rem;
      block-size: 0.9rem;
    }
    .pick__edit:focus-visible, .pick__visit:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    @media (hover: hover) {
      :global(.pick:hover), .pick__row:hover, .pick__edit:hover, .pick__visit:hover {
        background: var(--bg-box-hover);
      }
      .pick__edit:hover {
        color: var(--heading-color);
      }
    }
  }
</style>
