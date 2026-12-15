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
   * SAID BY ITS MARK (ADR-306): the trigger draws what you see with the
   * double monogram (`IdentityMark` with `space`): the company's cell in
   * lowercase, touching the show's. A tour adds its title, capped at
   * `--scope-title-max`; two shows, two cells; three or more, two and «+N».
   * «Todo» and «Personal» stay words. The whole name goes to the screen
   * reader and to the menu, whose chosen row may take two lines.
   *
   * ON A PHONE, COMPACT AT THE START OF THE TOP BAR (ADR-349 § 1; it was a
   * chip inside the island's capsule, ADR-305/306): `compact` says a show by
   * its cells alone, its menu opens down and holds what you see only: you
   * have your own monogram at the bar's other end (`AccountMenu`). On a
   * desktop, at the head of the rail, the same cells carry the name beside
   * them, as a pack.
   */
  import Menu from '$lib/components/Menu.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { usePins } from '$lib/stores/pins.svelte';
  import { scopePillLabel, type ScopeDoor } from '$lib/scope-door';
  import { pickPins, pickedRow, pickerRows, pickerTrigger, type PickerRow } from '$lib/scope-picker';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { appLocale, t } from '$lib/i18n';
  import { spaceName } from '$lib/utils/identity';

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

  let rows = $derived(pickerRows(workspaces, projects, lines));
  let picked = $derived(pickedRow(rows, pins.pins, workspaces, projects));
  let custom = $derived(picked ? '' : (scopePillLabel(pins.pins, door.tokenLabel) ?? ''));
  let head = $derived(pickerTrigger(pins.pins, workspaces, projects, lines, custom));
  let what = $derived(head.all ? t('scope.all', locale) : head.what || t('scope.personal', locale));
  let name = $derived(head.company ? `${head.company} · ${what}` : what);
  let spoken = $derived(head.company ? `${head.company}, ${what}` : what);

  // The cells: the company's and up to two shows'. On a desktop the words
  // always go beside them; compact only when the cells cannot say it.
  let marked = $derived(Boolean(head.company) || head.marks.length > 0);
  let words = $derived(!compact || head.words);
  // A company's symbol (ADR-327), by the name the trigger says and by a row's space.
  let symbolByName = $derived(new Map(workspaces.map((w) => [spaceName(w.name), w.mark_url ?? null])));
  let symbolById = $derived(new Map(workspaces.map((w) => [w.id, w.mark_url ?? null])));

  function rowLabel(r: PickerRow): string {
    if (r.kind === 'all') return t('scope.all', locale);
    if (r.kind === 'personal' && !r.label) return t('scope.personal', locale);
    return r.label;
  }
</script>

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
    {#if marked}<IdentityMark
        variant={words ? 'full' : 'compact'}
        accent={head.marks[0]?.accent}
        initials={head.marks[0]?.initials}
        name={words ? what : head.marks[0]?.name}
        also={head.marks.slice(1)}
        space={head.company ? { name: head.company, mark: symbolByName.get(head.company) } : null}
        size="var(--scope-mark)"
        decorative
      />{#if !words && head.rest > 0}<span class="pick__rest" aria-hidden="true">+{head.rest}</span>{/if}
    {:else}<span class="pick__what">{what}</span>{/if}<svg class="pick__caret" viewBox="0 0 10 10" aria-hidden="true"
      ><path d="M2 3.5 5 6.5 8 3.5" /></svg
    >
  {/snippet}
  {#snippet children({ close })}
    {#if compact}
      <!-- The voice of a label puts its words in capitals; the company's
           name stays as spaceName() wrote it (design-system, Identidad). -->
      <li role="presentation" class="pick__group">
        {t('scope.group_what', locale)}{#if head.company}{' · '}<span class="space-name">{head.company}</span>{/if}
      </li>
    {/if}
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
          <span class="pick__check" aria-hidden="true">✓</span>
        </button>
      </li>
    {/if}
    {#each rows as r, i (r.key)}
      {@const on = picked?.key === r.key}
      <!-- A rule between companies, and before your own spaces. -->
      {#if r.kind === 'space' || (r.kind === 'personal' && rows[i - 1]?.kind !== 'personal')}
        <li role="separator" class="pick__sep"></li>
      {/if}
      <li role="none">
        <button
          type="button"
          role="menuitemradio"
          aria-checked={on}
          class="menu__item pick__row pick__row--{r.level}"
          class:pick__row--space={r.kind === 'space'}
          class:pick__row--on={on}
          onclick={() => {
            close();
            const next = pickPins(r, picked, pins.pins);
            if (next) onpick(next);
          }}
        >
          <!-- A company with its cell, closed (the trigger's «te» opened);
               a show with its own. The mark is drawn, the name is said once. -->
          {#if r.kind === 'space'}
            <span class="pick__name"
              ><IdentityMark variant="full" space={{ name: r.label, mark: r.spaceId ? symbolById.get(r.spaceId) : null }} name={r.label} size="var(--scope-mark)" decorative
              /><span class="visually-hidden">{r.label}</span></span
            >
          {:else if r.kind === 'project'}
            <span class="pick__name"
              ><IdentityMark
                variant="full"
                accent={r.mark?.accent ?? 'var(--text-faint)'}
                initials={r.mark?.initials}
                icon={r.mark?.icon}
                slug={r.key}
                name={r.label}
                size="var(--scope-mark)"
                decorative
              /><span class="visually-hidden">{r.label}</span></span
            >
          {:else}
            <span class="pick__name">{rowLabel(r)}</span>
          {/if}
          {#if on}<span class="pick__check" aria-hidden="true">✓</span>{/if}
        </button>
      </li>
    {/each}
    <li role="separator" class="pick__sep"></li>
    <li role="none">
      <button
        type="button"
        role="menuitem"
        class="menu__item pick__row pick__more"
        onclick={() => {
          close(false);
          door.openPalette();
        }}>{t('scope.more', locale)}</button
      >
    </li>
  {/snippet}
</Menu>

<style>
  /* THE TRIGGER. The company's cell and the show's, what you see in ink,
     and a caret: a control in the body's face, the same height as the field.
     On a phone that height is the bar's one control size and `.hit` gives the
     finger its 44px (ADR-303). The name beside the cells keeps the trigger's
     ink and stops at the title's measure (IdentityMark's contract). */
  :global(.pick) {
    --mark-name-ink: currentColor;
    --mark-name-max: var(--scope-title-max);
    --mark-name-gap: var(--space-xs);
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    max-inline-size: 100%;
    min-inline-size: 0;
    block-size: var(--shell-field-size, var(--control-size-m));
    padding-inline: var(--space-m) var(--space-s);
    border: var(--line-hairline) solid var(--border-color-light);
    border-radius: var(--radius-circle);
    background: var(--bg-ultra-light);
    color: var(--heading-color);
    font: inherit;
    font-size: var(--text-s);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: border-color var(--transition);
  }
  :global(.pick:not(.pick--compact)) {
    inline-size: 100%;
    justify-content: space-between;
    min-block-size: max(2.75rem, var(--touch-target));
    border-radius: var(--radius-l);
    box-shadow: var(--box-shadow-1);
    font-weight: 600;
  }
  /* With cells, they open the trigger closer to its edge than a word. */
  :global(.pick:has(.mark)) {
    padding-inline-start: var(--space-s);
  }
  /* Inside the rounded scope pill, omit the company stage bottom rule so it
     never reads as an underline across the pill label. */
  :global(.pick .mark__stage) {
    min-inline-size: 0;
    flex-shrink: 1;
    border-block-end: 0;
    padding-block: 0;
  }
  @media (hover: hover) {
    :global(.pick:hover) {
      border-color: var(--border-color-dark);
    }
  }
  :global(.pick:focus-visible) {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: var(--focus-offset);
  }
  .pick__what {
    flex: 0 1 auto;
    min-inline-size: 0;
    max-inline-size: var(--scope-title-max);
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pick__rest {
    flex: none;
  }
  .pick__caret {
    flex: none;
    inline-size: 0.625rem;
    block-size: 0.625rem;
    fill: none;
    stroke: var(--text-muted);
    stroke-width: var(--mark-stroke);
  }

  /* COMPACT (ADR-349): the phone's top bar, the cells alone, the air of a
     chip round them; `.hit` gives it the finger's 44. */
  :global(.pick.pick--compact) {
    padding-inline: var(--space-xs) var(--space-s);
  }
  :global(.pick.pick--compact:has(.pick__what)) {
    padding-inline-start: var(--space-s);
  }
  /* The compact menu opens with what it is, in the label's voice; the
     company's name inside it stays lowercase (`.space-name`, base.css). */
  .pick__group {
    padding-block: var(--space-xs) var(--space-2xs);
    padding-inline: var(--space-s);
    font-size: var(--text-2xs);
    font-weight: 500;
    letter-spacing: var(--mono-letter-spacing);
    text-transform: uppercase;
    color: var(--text-faint);
  }

  /* THE LIST, THE LEGEND (ADR-313). Rows touch, each drawn at --pick-row
     (44 on a phone: the reach is the row, no neighbour's is stepped on).
     The cells at --scope-mark, as in the trigger, with --pick-name-gap of
     air; and a ladder: a show starts under its company's name, a tour under
     its show's (--pick-step, one cell and that air). */
  :global(.menu:has(.pick__row)) {
    --mark-name-gap: var(--pick-name-gap);
    gap: 0;
    inline-size: max-content;
    max-inline-size: min(22rem, calc(100vw - 2 * var(--shell-gutter)));
    max-block-size: calc(100dvh - var(--header-height) - var(--space-l));
    overflow-y: auto;
  }
  .pick__row {
    gap: var(--space-s);
    min-block-size: var(--pick-row);
    padding-block: var(--space-2xs);
  }
  .pick__row--1 {
    padding-inline-start: calc(var(--space-s) + var(--pick-step));
  }
  .pick__row--2 {
    padding-inline-start: calc(var(--space-s) + 2 * var(--pick-step));
    color: var(--text-muted);
  }
  /* A company heads its group: its name in the title's ink, at 500. */
  .pick__row--space {
    --mark-name-ink: var(--heading-color);
    font-weight: 500;
  }
  /* WHAT YOU SEE, on raised paper with its edge and its ✓ in ink: it is
     the strongest thing in the list, stronger than a pointer passing. */
  .pick__row--on,
  .pick__row--on:hover {
    --mark-name-ink: var(--heading-color);
    background: var(--bg-ultra-light);
    box-shadow: inset 0 0 0 var(--line-hairline) var(--border-color-dark);
    color: var(--heading-color);
    font-weight: 500;
  }
  /* A pointer passing is quieter (a mouse only: base.css). */
  @media (hover: hover) {
    .pick__row:not(.pick__row--on):hover {
      background: var(--bg-light);
    }
  }
  /* The chosen row says the whole name, in two lines if it needs them. */
  .pick__row--on > .pick__name {
    white-space: normal;
  }
  .pick__name {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pick__check {
    flex: none;
    color: var(--text-muted);
  }
  .pick__row--on > .pick__check {
    color: var(--heading-color);
  }
  .pick__sep {
    block-size: 0;
    margin-block: var(--space-xs);
    border-block-start: var(--line-hairline) solid var(--border-color-light);
  }
  .pick__more {
    color: var(--text-muted);
  }
</style>
