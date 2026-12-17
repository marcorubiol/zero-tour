<script module lang="ts">
  import type { Slip, DateEvent } from '$lib/month-events';

  export interface Booking {
    slip: Slip;
    date: DateEvent | null;
    place: string;
    detail: string;
    hour: string | null;
    held: boolean;
    urgent: string | null;
    clash: string | null;
  }

  export interface BoardDay {
    day: string;
    label: string;
    today: boolean;
    past: boolean;
    lead: boolean;
    month: string | null;
    cells: { bookings: Booking[]; out: string[] }[];
    notes: string[];
    occupied: boolean;
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { resolve } from '$app/paths';
  import { SvelteSet } from 'svelte/reactivity';
  import { appLocale, t } from '$lib/i18n';
  import { accentVarFor } from '$lib/utils/accent';
  import Avatar from '../Avatar.svelte';
  import IdentityMark from '../IdentityMark.svelte';
  import type { RouteHeadVM } from '../AgendaRoute.svelte';

  interface Props {
    days: BoardDay[];
    heads: RouteHeadVM[];
    byPerson: boolean;
    aside?: Snippet;
    groupHead?: Snippet<[RouteHeadVM]>;
    note?: Snippet;
    openDay?: string | null;
    onDayOpen?: (iso: string) => void;
    onDateOpen?: (date: DateEvent, from?: Element) => void;
    opened: Snippet<[string]>;
  }
  let { days, heads, byPerson, aside, groupHead, note, openDay, onDayOpen, onDateOpen, opened }: Props = $props();
  const locale = appLocale();
  const expanded = new SvelteSet<string>();
  let headerHeight = $state(0);

  // Keep the first of each month addressable. Never collapse a day just
  // because its only booking is on another page of the board.
  let sections = $derived.by(() => {
    const groups: { first: BoardDay; quiet: BoardDay[] }[] = [];
    for (const day of days) {
      const prev = groups.at(-1);
      if (day.occupied || day.today) groups.push({ first: day, quiet: [] });
      else if (prev?.quiet.length && day.day.slice(0, 7) === prev.first.day.slice(0, 7)) prev.quiet.push(day);
      else groups.push({ first: day, quiet: [day] });
    }
    return groups;
  });
</script>

{#snippet booking(item: Booking)}
  {@const project = item.slip.project}
  <span class="booking" class:booking--held={item.held}>
    {#if byPerson && project}
      <span class="booking__project">
        <IdentityMark accent={accentVarFor(project)} name={project.name} initials={project.initials} icon={project.icon}
          markMode={project.mark_mode} markUrl={project.mark_url} markStyle={project.mark_style} slug={project.slug} decorative />
        <span>{project.name}</span>
      </span>
    {/if}
    <span class="booking__where">
      <strong>{item.place}</strong>
      {#if item.detail}<span>{item.detail}</span>{/if}
      {#if item.urgent}<span class="booking__due" data-testid="route-due">{item.urgent}</span>{/if}
    </span>
    <span class="booking__when">
      {#if item.held}<span class="booking__hold">{t('planner.hold_plain', locale)}</span>{/if}
      {#if item.hour}<strong>{item.hour}</strong>
      {:else if !item.date}<span class="booking__pending" title={t('planner.time_pending', locale)} aria-label={t('planner.time_pending', locale)}>—</span>{/if}
    </span>
  </span>
{/snippet}

{#snippet dayRow(row: BoardDay)}
  <div class="schedule__row" class:quiet={!row.occupied && !row.today} class:past={row.past} class:today={row.today} class:selected={openDay === row.day}
    data-row={row.day} data-day={row.day} data-testid="route-row">
    <button class="schedule__date" type="button" aria-expanded={openDay === row.day} onclick={() => onDayOpen?.(row.day)}>
      <time datetime={row.day}>{row.label}</time>
      {#if row.today}<span>{t('planner.today', locale)}</span>{/if}
    </button>
    {#each row.cells as cell, i (heads[i]!.key)}
      {@const conflicts = [...new Set(cell.bookings.flatMap(b => b.clash ? [b.clash] : []))]}
      <div class="schedule__cell" class:conflict={conflicts.length > 0} data-testid="board-cell">
        {#each conflicts as conflict (conflict)}
          <button type="button" class="schedule__conflict" data-testid="route-clash"
            aria-expanded={openDay === row.day} onclick={() => onDayOpen?.(row.day)}>{conflict} ›</button>
        {/each}
        {#each cell.bookings as item (item.slip.id)}
          {@const label = [row.label, heads[i]!.name, byPerson && item.slip.project?.name, item.place, item.detail, item.hour,
            item.held && t('planner.hold_plain', locale), item.urgent].filter(Boolean).join(' · ')}
          {#if !item.date && item.slip.href}
            <a class="schedule__item" href={resolve(item.slip.href as `/app/${string}/performance/${string}`)} aria-label={label}>{@render booking(item)}</a>
          {:else}
            <button type="button" class="schedule__item" aria-label={label}
              onclick={(e) => item.date && onDateOpen ? onDateOpen(item.date, e.currentTarget) : onDayOpen?.(row.day)}>
              {@render booking(item)}
            </button>
          {/if}
        {/each}
        {#each cell.out as text, k (k)}<span class="schedule__out" data-testid="route-away">{text}</span>{/each}
      </div>
    {/each}
    {#if row.notes.length || (!row.occupied && row.today)}
      <button type="button" class="schedule__notes" onclick={() => onDayOpen?.(row.day)}>
        {row.notes.join(' · ') || t('desk.piece_none', locale)}
      </button>
    {/if}
  </div>
  {@render opened(row.day)}
{/snippet}

<div class="schedule" class:single={heads.length === 1}
  style:--count={Math.max(1, heads.length)} style:--head-height={headerHeight + 'px'} data-testid="agenda-route">
  <div class="schedule__header" data-testid="board-heads" data-board-band bind:offsetHeight={headerHeight}>
    <div class="schedule__label">{t('perf.date', locale)}{#if aside}{@render aside()}{/if}</div>
    {#each heads as h (h.key)}
      <div class="schedule__heading">
        <div class="schedule__head" data-testid="board-head" data-board-line={h.key} title={h.name} tabindex="-1">
          {#if h.kind === 'group' && groupHead}
            {@render groupHead(h)}
          {:else}
            {#if h.kind === 'person'}
              <Avatar size="xs" name={h.name} decorative />
            {:else if h.kind === 'show' && h.accent}
              <IdentityMark accent={h.accent} name={h.name} initials={h.initials} icon={h.icon} markMode={h.markMode}
                markUrl={h.markUrl} markStyle={h.markStyle} slug={h.slug} decorative />
            {/if}
            <span>{h.name}</span>
          {/if}
        </div>
        {#if heads.length === 1}
          {#if byPerson}<span class="schedule__legend">{t('planner.ro_place', locale)}</span>{/if}
          <span class="schedule__legend">{t('call.time', locale)}</span>
        {/if}
      </div>
    {/each}
    {#if note}<div class="schedule__note" data-testid="board-note">{@render note()}</div>{/if}
  </div>
  {#each sections as { first, quiet } (first.day)}
    {#if first.month}
      <h3 data-month={first.day.slice(0, 7)}>{first.month}</h3>
    {/if}
    {#if quiet.length && first.lead && !quiet.some(day => day.day === openDay)}
      <div data-day={first.day}></div>
    {:else if quiet.length > 1}
      {@const last = quiet[quiet.length - 1]!}
      {@const show = expanded.has(first.day) || quiet.some(day => day.day === openDay)}
      <button type="button" class="schedule__gap" data-day={first.day} aria-expanded={show}
        onclick={() => {
          if (openDay && quiet.some(day => day.day === openDay)) onDayOpen?.(openDay);
          if (show) expanded.delete(first.day);
          else expanded.add(first.day);
        }}>
        <span>{first.label} – {last.label}</span>
        <span class="visually-hidden">{t('desk.piece_none', locale)}</span>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.5">
          <path d={show ? 'M4 10l4-4 4 4' : 'M4 6l4 4 4-4'} />
        </svg>
      </button>
      {#if show}
        {#each quiet as day (day.day)}{@render dayRow(day)}{/each}
      {/if}
    {:else}
      {@render dayRow(first)}
    {/if}
  {/each}
</div>

<style>
  @layer components {
    .schedule {
      --cols: 7rem repeat(var(--count), minmax(0, 1fr));
      font-size: var(--text-s);
      color: var(--text-color);
      min-inline-size: 0;
      font-variant-numeric: tabular-nums;
    }
    .schedule :is(button, a) {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      background: transparent;
      color: inherit;
      border: 0;
      padding: var(--space-xs) var(--space-s);
      text-align: start;
      text-decoration: none;
      font: inherit;
      cursor: pointer;
      border-radius: var(--radius-m);
      min-block-size: 2.75rem;
    }
    .schedule :is(button, a):focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: -2px;
    }
    @media (hover: hover) {
      .schedule :is(button, a):hover { background: var(--bg-light); color: var(--heading-color); }
    }
    .schedule__header, .schedule__row {
      display: grid;
      grid-template-columns: var(--cols);
      align-items: center;
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .schedule__header {
      position: sticky;
      inset-block-start: var(--month-axis-top);
      background: var(--body-bg-color);
      z-index: 2;
      border-color: var(--border-color-dark);
    }
    .schedule__label, .schedule__head, .schedule__note {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-s);
      min-inline-size: 0;
    }
    .schedule__head {
      --bgm-room: 10rem;
      justify-content: center;
      color: var(--heading-color);
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .schedule__heading { min-inline-size: 0; }
    .schedule__legend { display: none; }
    .single .schedule__head { justify-content: start; }
    @container agenda (min-width: 42rem) {
      .single .schedule__heading {
        display: grid;
        grid-template-columns: 30% 1fr auto;
        padding-inline: var(--space-s);
        align-items: center;
        gap: var(--space-s);
      }
      .single .schedule__head { padding-inline: 0; }
      .schedule__legend {
        display: block;
        color: var(--text-muted);
        font-size: var(--text-xs);
      }
      .schedule__legend:last-child { grid-column: -2; }
    }
    .schedule__label, .schedule__note, .schedule__out {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .schedule__note {
      grid-column: 1 / -1;
      justify-content: space-between;
      background: var(--bg-light);
    }
    .schedule [data-day], .schedule h3, .schedule :is(button, a) {
      scroll-margin-block-start: calc(var(--month-axis-top) + var(--head-height));
    }
    .schedule h3 {
      font-size: var(--text-l);
      margin: var(--space-l) 0 0;
      padding: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-dark);
    }
    .schedule__row { padding-block: var(--space-2xs); }
    .schedule__row:has(.conflict) .schedule__date { color: var(--signal-clash); }
    .schedule__item + .schedule__item { border-block-start: var(--line-hairline) solid var(--border-color-light); border-radius: 0; }
    .schedule .schedule__date {
      grid-row: 1;
      align-self: stretch;
      flex-direction: column;
      justify-content: center;
      align-items: start;
      font-weight: 600;
      text-transform: capitalize;
    }
    .today .schedule__date span {
      font-size: var(--text-xs);
      color: var(--surface-focus-ink);
      background: var(--surface-focus);
      padding: var(--space-2xs) var(--space-xs);
      border-radius: var(--radius-s);
    }
    .today, .selected { background: var(--bg-light); }
    .past, .quiet, .booking__pending { color: var(--text-muted); }
    .quiet .schedule__date { min-block-size: 2rem; font-size: var(--text-xs); font-weight: 400; }
    .schedule__cell {
      container-type: inline-size;
      display: grid;
      align-content: center;
      min-inline-size: 0;
      grid-template-columns: minmax(0, 1fr);
      align-self: stretch;
      border-inline-start: var(--line-hairline) solid var(--border-color-light);
    }
    .schedule__cell.conflict {
      border-radius: var(--radius-m);
      border-inline-start: var(--line-thick) var(--signal-clash-style) var(--signal-clash);
      background: color-mix(in oklch, var(--signal-clash) 5%, var(--body-bg-color));
    }
    .schedule .schedule__conflict {
      color: var(--signal-clash);
      font-weight: 600;
      justify-self: start;
    }
    .schedule .schedule__notes, .schedule__out {
      grid-column: 2 / -1;
      color: var(--text-muted);
      font-size: var(--text-xs);
      overflow-wrap: anywhere;
    }
    .schedule__cell .schedule__out { grid-column: 1; padding: var(--space-xs) var(--space-s); }
    .schedule__row:has(.schedule__notes):not(:has(.schedule__item,.schedule__out)) .schedule__cell { display: none; }
    .schedule__row:not(:has(.schedule__item,.schedule__out)) .schedule__notes { grid-row: 1; }
    .schedule .schedule__gap {
      inline-size: 100%;
      color: var(--text-muted);
      font-size: var(--text-xs);
      gap: var(--space-s);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      border-radius: 0;
    }
    .schedule__gap span:first-child { min-inline-size: 7rem; text-transform: capitalize; }
    .schedule__item { min-inline-size: 0; }
    .booking {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-2xs) var(--space-s);
      align-items: center;
      inline-size: 100%;
      overflow-wrap: anywhere;
    }
    .booking__project, .booking__when {
      display: flex;
      gap: var(--space-xs);
      align-items: center;
    }
    .booking__project { font-weight: 500; }
    .booking__project :global(.mark) { flex-shrink: 0; }
    .booking__where { display: grid; grid-column: 1; }
    .booking__where span, .booking__hold {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
    .booking__when { grid-column: 2; grid-row: 1; flex-wrap: wrap; justify-content: end; max-inline-size: 9rem; }
    @container (max-width: 24rem) {
      .booking__when { max-inline-size: 6rem; }
    }
    .booking--held { font-style: italic; }
    .booking__hold { font-style: normal; }
    .booking__due { color: var(--missing-ink); font-size: var(--text-xs); }
    @media (max-width: 47.999rem) {
      .schedule {
        --cols: 4.75rem repeat(var(--count), minmax(0, 1fr));
      }
      .schedule__gap span:first-child {
        min-inline-size: 4.75rem;
      }
    }
    @container (min-width: 27rem) {
      .booking:has(.booking__project) { grid-template-columns: 30% minmax(0, 1fr) auto; }
      .booking__where { grid-column: auto; }
      .booking__when { grid-column: -2; }
    }
  }
</style>
