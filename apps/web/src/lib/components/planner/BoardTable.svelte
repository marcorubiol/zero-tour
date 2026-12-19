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
    /** First names of people going (shown in Show mode). */
    people?: string[];
  }

  export interface AwayEntry {
    label: string;
    tentative: boolean;
  }

  export interface BoardDay {
    day: string;
    label: string;
    weekday: string;
    dayNum: string;
    monthShort: string | null;
    weekend: boolean;
    today: boolean;
    past: boolean;
    lead: boolean;
    month: string | null;
    closed: boolean;
    closedLabel: string | null;
    hasClash: boolean;
    cells: { bookings: Booking[]; out: AwayEntry[] }[];
    notes: string[];
    occupied: boolean;
  }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { untrack } from 'svelte';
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
    /** Incremented by the page to return the horizontal scroll back to Today. */
    alignTick?: number;
    /** Called when horizontal scroll nears the right edge so more months load on demand. */
    onReachEnd?: () => void;
    /** Explicit left-edge door to reveal earlier days before Today. */
    onReachStart?: () => void | Promise<void>;
    pastLoading?: boolean;
    earlierLabel?: string;
    noEarlierLabel?: string;
    loading?: boolean;
    loadingLabel?: string;
    emptyLabel?: string;
  }

  let {
    days,
    heads,
    byPerson,
    openDay,
    onDayOpen,
    onDateOpen,
    opened,
    alignTick = 0,
    onReachEnd,
    onReachStart,
    pastLoading = false,
    earlierLabel = '',
    noEarlierLabel = '',
    loading = false,
    loadingLabel = '',
    emptyLabel = '',
  }: Props = $props();
  const locale = appLocale();
  const expandedGaps = new SvelteSet<string>();
  let activeOnly = $state(false);
  let scrollEl = $state<HTMLDivElement | null>(null);
  let didInitialScroll = false;
  let userScrolled = false;
  let prevBeforeTodaySig = '';
  let lastAlignTick = untrack(() => alignTick);

  type ColItem =
    | { kind: 'day'; day: BoardDay; wide: boolean; showMonth: boolean }
    | { kind: 'gap'; first: BoardDay; last: BoardDay; days: BoardDay[]; showMonth: boolean };

  const dayHasContent = (d: BoardDay) =>
    d.closed || d.day === openDay || d.cells.some((c) => c.bookings.length > 0 || c.out.length > 0);

  /** Visible timeline columns:
   *  - Active days (shows, travel, options, absences in view, closures, or openDay) get wide readable columns.
   *  - In "All days" mode: 1–2 quiet days stay slim clickable ticks; 3+ consecutive quiet days in the
   *    same month fold into a compact expandable gap column so empty stretches never drown the board.
   *  - In "Active days only" mode: only today + active days + openDay appear. */
  let columns = $derived.by((): ColItem[] => {
    const visible = days.filter((d) => !d.lead || dayHasContent(d) || d.today);
    if (activeOnly) {
      const kept = visible.filter((d) => dayHasContent(d) || d.today);
      const list = kept.length > 0 ? kept : visible.slice(0, 7);
      let prevMonth = '';
      return list.map((day) => {
        const m = day.day.slice(0, 7);
        const showMonth = m !== prevMonth;
        prevMonth = m;
        return { kind: 'day', day, wide: dayHasContent(day), showMonth };
      });
    }

    const raw: ({ kind: 'day'; day: BoardDay } | { kind: 'gap'; days: BoardDay[] })[] = [];
    for (const d of visible) {
      const busy = dayHasContent(d) || d.today;
      if (busy) {
        raw.push({ kind: 'day', day: d });
      } else {
        const prev = raw.at(-1);
        if (prev?.kind === 'gap' && prev.days[0]!.day.slice(0, 7) === d.day.slice(0, 7)) {
          prev.days.push(d);
        } else {
          raw.push({ kind: 'gap', days: [d] });
        }
      }
    }

    const out: ColItem[] = [];
    let prevMonth = '';
    for (const item of raw) {
      if (item.kind === 'day') {
        const m = item.day.day.slice(0, 7);
        const showMonth = m !== prevMonth;
        prevMonth = m;
        out.push({ kind: 'day', day: item.day, wide: dayHasContent(item.day), showMonth });
      } else if (item.days.length < 3 || expandedGaps.has(item.days[0]!.day)) {
        for (const d of item.days) {
          const m = d.day.slice(0, 7);
          const showMonth = m !== prevMonth;
          prevMonth = m;
          out.push({ kind: 'day', day: d, wide: false, showMonth });
        }
      } else {
        const first = item.days[0]!;
        const last = item.days[item.days.length - 1]!;
        const m = first.day.slice(0, 7);
        const showMonth = m !== prevMonth;
        prevMonth = m;
        out.push({ kind: 'gap', first, last, days: item.days, showMonth });
      }
    }
    return out;
  });

  /** Per-row summary for the sticky left rail: immediately answers who's busy, who clashes, and who's free. */
  let rowSummaries = $derived.by(() =>
    heads.map((_, rowIdx) => {
      let dates = 0;
      let awayDays = 0;
      let clashes = 0;
      for (const d of days) {
        const cell = d.cells[rowIdx];
        if (!cell) continue;
        if (cell.bookings.length > 0) dates += 1;
        if (cell.out.length > 0) awayDays += 1;
        if (cell.bookings.some((b) => b.clash)) clashes += 1;
      }
      return { dates, awayDays, clashes };
    }),
  );

  let hasPastCol = $derived(Boolean(onReachStart));
  let gridCols = $derived(
    [
      'var(--board-rail)',
      ...(hasPastCol ? ['var(--board-past-col)'] : []),
      ...columns.map((c) => (c.kind === 'gap' ? 'var(--board-gap-col)' : c.wide ? 'var(--board-wide-col)' : 'var(--board-slim-col)')),
    ].join(' '),
  );

  let todayIdx = $derived(columns.findIndex((c) => c.kind === 'day' && c.day.today));
  let hasToday = $derived(todayIdx >= 0);
  let beforeTodaySig = $derived.by(() => {
    if (todayIdx <= 0) return '';
    return columns
      .slice(0, todayIdx)
      .map((c) => (c.kind === 'gap' ? `g:${c.first.day}` : `${c.wide ? 'w' : 's'}:${c.day.day}`))
      .join('|');
  });

  function alignTimeline(smooth = false) {
    if (!scrollEl) return;
    // When Today is the very first column (hard stop at Today), keep scrollLeft at 0
    // so the discrete left-edge «Earlier» door and Today both sit cleanly beside the rail.
    if (todayIdx <= 0) {
      scrollEl.scrollTo({ left: 0, behavior: smooth ? 'smooth' : 'instant' });
      return;
    }
    const todayHead = scrollEl.querySelector<HTMLElement>('[data-board-today="true"]');
    const rail = scrollEl.querySelector<HTMLElement>('.board__corner');
    if (!todayHead || !rail) {
      scrollEl.scrollTo({ left: 0, behavior: smooth ? 'smooth' : 'instant' });
      return;
    }
    const delta = todayHead.getBoundingClientRect().left - rail.getBoundingClientRect().right;
    const target = Math.max(0, Math.round(scrollEl.scrollLeft + delta));
    scrollEl.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'instant' });
  }

  async function handleEarlier() {
    if (!onReachStart || pastLoading) return;
    userScrolled = true;
    const el = scrollEl;
    const prevWidth = el?.scrollWidth ?? 0;
    const prevLeft = el?.scrollLeft ?? 0;
    await onReachStart();
    await new Promise((r) => requestAnimationFrame(r));
    if (!el || !el.isConnected) return;
    const added = el.scrollWidth - prevWidth;
    if (added > 0) {
      const target = Math.max(0, Math.round(prevLeft + added - 180));
      el.scrollTo({ left: target, behavior: 'instant' });
    }
  }

  const HORIZ_REACH = 260;
  function checkHorizontalEnd() {
    if (!scrollEl || !onReachEnd || scrollEl.clientWidth === 0 || heads.length === 0 || columns.length === 0) return;
    const remaining = scrollEl.scrollWidth - scrollEl.scrollLeft - scrollEl.clientWidth;
    if (remaining < HORIZ_REACH) onReachEnd();
  }

  $effect(() => {
    const el = scrollEl;
    if (!el) return;
    const markUser = () => { userScrolled = true; };
    const onScroll = () => checkHorizontalEnd();
    const passive = { passive: true } as const;
    el.addEventListener('pointerdown', markUser, passive);
    el.addEventListener('touchstart', markUser, passive);
    el.addEventListener('wheel', markUser, passive);
    el.addEventListener('scroll', onScroll, passive);
    return () => {
      el.removeEventListener('pointerdown', markUser);
      el.removeEventListener('touchstart', markUser);
      el.removeEventListener('wheel', markUser);
      el.removeEventListener('scroll', onScroll);
    };
  });

  $effect(() => {
    const sig = beforeTodaySig;
    if (!scrollEl || !hasToday || heads.length === 0) return;
    if (!didInitialScroll) {
      didInitialScroll = true;
      prevBeforeTodaySig = sig;
      untrack(() => requestAnimationFrame(() => alignTimeline(false)));
      return;
    }
    if (sig !== prevBeforeTodaySig) {
      prevBeforeTodaySig = sig;
      if (!userScrolled) {
        untrack(() => requestAnimationFrame(() => alignTimeline(false)));
      }
    }
  });

  $effect(() => {
    const tickVal = alignTick;
    if (tickVal === lastAlignTick) return;
    lastAlignTick = tickVal;
    userScrolled = false;
    didInitialScroll = true;
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    untrack(() => requestAnimationFrame(() => alignTimeline(!reduce)));
  });

  $effect(() => {
    void columns.length;
    void heads.length;
    if (!scrollEl || !onReachEnd || heads.length === 0 || columns.length === 0) return;
    const id = requestAnimationFrame(checkHorizontalEnd);
    return () => cancelAnimationFrame(id);
  });

  function setActiveOnly(next: boolean) {
    activeOnly = next;
    requestAnimationFrame(() => {
      if (!scrollEl) return;
      if (next) scrollEl.scrollTo({ left: 0, behavior: 'instant' });
      else alignTimeline(false);
    });
  }

  function rowSubtitle(s: { dates: number; awayDays: number; clashes: number }, kind: RouteHeadVM['kind']): { text: string; clashText: string | null } {
    const clashText =
      s.clashes > 0
        ? `${s.clashes} ${t(s.clashes === 1 ? 'planner.season_clash_one' : 'planner.season_clashes', locale)}`
        : null;
    const parts: string[] = [];
    if (s.dates > 0) parts.push(t(s.dates === 1 ? 'planner.board_dates_one' : 'planner.board_dates_many', locale, { n: s.dates }));
    if (s.awayDays > 0) parts.push(t(s.awayDays === 1 ? 'planner.board_out_one' : 'planner.board_out_many', locale, { n: s.awayDays }));
    if (parts.length > 0) return { text: parts.join(' · '), clashText };
    if (clashText) return { text: '', clashText };
    return { text: kind === 'person' ? t('planner.board_available', locale) : '', clashText: null };
  }

  function railCountLabel(): string {
    const n = heads.filter((h) => h.kind !== 'nocast').length;
    if (byPerson) return t(n === 1 ? 'planner.board_people_one' : 'planner.board_people_many', locale, { n });
    return t(n === 1 ? 'planner.board_shows_one' : 'planner.board_shows_many', locale, { n });
  }

  function formatPeople(names: string[] | undefined): string {
    if (!names || names.length === 0) return '';
    if (names.length <= 2) return names.join(', ');
    return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
  }
</script>

{#snippet bookingCard(item: Booking, rowLabel: string, dayIso: string, dayLabel: string)}
  {@const project = item.slip.project}
  {@const tone = project ? accentVarFor(project) : undefined}
  {@const peopleText = !byPerson ? formatPeople(item.people) : ''}
  {@const aria = [
    dayLabel,
    rowLabel,
    byPerson && project?.name,
    item.place,
    item.detail,
    peopleText,
    item.hour,
    item.held && t('planner.hold_plain', locale),
    item.urgent,
  ]
    .filter(Boolean)
    .join(' · ')}
  {#snippet inner()}
    <span class="bcard__top">
      {#if byPerson && project}
        <span class="bcard__mark">
          <IdentityMark
            mini
            accent={tone}
            name={project.name}
            initials={project.initials}
            icon={project.icon}
            markMode={project.mark_mode}
            markUrl={project.mark_url}
            markStyle={project.mark_style}
            slug={project.slug}
            decorative
          />
        </span>
      {/if}
      <strong class="bcard__place">{item.place}{#if item.held}?{/if}</strong>
      {#if item.hour}
        <span class="bcard__hour">{item.hour}</span>
      {:else if !item.date}
        <span class="bcard__hour bcard__hour--pending" title={t('planner.time_pending', locale)} aria-label={t('planner.time_pending', locale)}>—</span>
      {/if}
    </span>
    {#if !byPerson}
      {#if peopleText}
        <span class="bcard__sub">{peopleText}</span>
      {:else if !item.date}
        <span class="bcard__sub bcard__sub--empty">{t('planner.no_cast', locale)}</span>
      {/if}
    {:else}
      {@const personSub = [project?.name, item.detail].filter(Boolean).join(' · ')}
      {#if personSub}
        <span class="bcard__sub">{personSub}</span>
      {/if}
    {/if}
    {#if item.urgent}
      <span class="bcard__due" data-testid="route-due">{item.urgent}</span>
    {/if}
  {/snippet}

  {#if !item.date && item.slip.href}
    <a
      class="bcard"
      class:bcard--held={item.held}
      style:--card-accent={tone}
      href={resolve(item.slip.href as `/app/${string}/performance/${string}`)}
      aria-label={aria}
    >{@render inner()}</a>
  {:else}
    <button
      type="button"
      class="bcard"
      class:bcard--held={item.held}
      style:--card-accent={tone}
      aria-label={aria}
      onclick={(e) => (item.date && onDateOpen ? onDateOpen(item.date, e.currentTarget) : onDayOpen?.(dayIso))}
    >{@render inner()}</button>
  {/if}
{/snippet}

<div class="board" data-testid="agenda-route">
  <div class="board__bar">
    <span class="board__count">
      {railCountLabel()}{#if !hasPastCol && noEarlierLabel}<span class="board__past-none" role="status" data-testid="agenda-past" data-past="none"> · {noEarlierLabel}</span>{/if}
    </span>
    <div class="board__controls">
      <div class="board__seg" role="group" aria-label={t('perf.date', locale)}>
        <button
          type="button"
          class="board__seg-btn hit"
          class:board__seg-btn--on={!activeOnly}
          aria-pressed={!activeOnly}
          onclick={() => setActiveOnly(false)}
        >{t('planner.board_all_days', locale)}</button>
        <button
          type="button"
          class="board__seg-btn hit"
          class:board__seg-btn--on={activeOnly}
          aria-pressed={activeOnly}
          onclick={() => setActiveOnly(true)}
        >{t('planner.board_active_only', locale)}</button>
      </div>
    </div>
  </div>

  {#if heads.length === 0}
    <p class="board__empty" role="status">{loading ? loadingLabel : emptyLabel}</p>
  {:else}
  <div class="board__scroll" bind:this={scrollEl}>
    <div class="board__grid" style:grid-template-columns={gridCols} data-testid="board-heads" data-board-band>
      <!-- Top-left sticky corner -->
      <div class="board__corner">
        <span>{byPerson ? t('planner.lanes_person', locale) : t('planner.lanes_scope', locale)}</span>
      </div>

      <!-- Discrete left-edge door to reveal earlier days past Today's hard stop -->
      {#if hasPastCol}
        <button
          type="button"
          class="board__pasthead"
          data-testid="agenda-past"
          data-past={pastLoading ? 'loading' : 'more'}
          disabled={pastLoading}
          aria-label={earlierLabel || t('planner.past_earlier', locale)}
          title={earlierLabel || t('planner.past_earlier', locale)}
          onclick={() => void handleEarlier()}
        >
          <span class="board__past-chev" aria-hidden="true">‹</span>
          <span class="board__past-word">{pastLoading ? '…' : (earlierLabel || t('planner.past_earlier_short', locale))}</span>
        </button>
      {/if}

      <!-- Sticky day column headers -->
      {#each columns as col (col.kind === 'day' ? col.day.day : `gap:${col.first.day}`)}
        {#if col.kind === 'day'}
          {@const d = col.day}
          <button
            type="button"
            class="board__dayhead"
            class:board__dayhead--today={d.today}
            class:board__dayhead--weekend={d.weekend}
            class:board__dayhead--past={d.past}
            class:board__dayhead--selected={openDay === d.day}
            class:board__dayhead--clash={d.hasClash}
            class:board__dayhead--slim={!col.wide}
            data-day={d.day}
            data-row={d.day}
            data-board-today={d.today ? 'true' : undefined}
            aria-expanded={openDay === d.day}
            onclick={() => onDayOpen?.(d.day)}
          >
            <span class="board__dayhead-top">
              {#if col.showMonth && d.monthShort}
                <span class="board__month">{d.monthShort}</span>
              {:else if d.today}
                <span class="board__today-tag">{t('planner.today', locale)}</span>
              {:else if d.closed}
                <span class="board__closed-tag">{t('planner.board_closed', locale)}</span>
              {/if}
            </span>
            <span class="board__dayhead-date">
              <span class="board__wd">{d.weekday}</span>
              <strong class="board__num">{d.dayNum}</strong>
            </span>
          </button>
        {:else}
          <button
            type="button"
            class="board__gaphead"
            data-day={col.first.day}
            aria-expanded="false"
            title={`${col.first.label} – ${col.last.label}`}
            onclick={() => expandedGaps.add(col.first.day)}
          >
            {#if col.showMonth && col.first.monthShort}
              <span class="board__month">{col.first.monthShort}</span>
            {/if}
            <span class="board__gap-span">{col.first.dayNum}–{col.last.dayNum}</span>
            <span class="board__gap-chev" aria-hidden="true">›</span>
          </button>
        {/if}
      {/each}

      <!-- One horizontal row per person or per show -->
      {#each heads as h, rowIdx (h.key)}
        {@const summary = rowSummaries[rowIdx]!}
        {@const sub = rowSubtitle(summary, h.kind)}
        <div
          class="board__rowhead"
          class:board__rowhead--nocast={h.kind === 'nocast'}
          class:board__rowhead--clash={summary.clashes > 0}
          data-testid="board-head"
          data-board-line={h.key}
          title={h.name}
          tabindex="-1"
        >
          <span class="board__rowhead-id">
            {#if h.kind === 'person'}
              <Avatar size="xs" name={h.name} decorative />
            {:else if h.kind === 'show' && h.accent}
              <IdentityMark
                mini
                accent={h.accent}
                name={h.name}
                initials={h.initials}
                icon={h.icon}
                markMode={h.markMode}
                markUrl={h.markUrl}
                markStyle={h.markStyle}
                slug={h.slug}
                decorative
              />
            {:else if h.kind === 'nocast'}
              <span class="board__nocast-dot" aria-hidden="true">?</span>
            {/if}
            <span class="board__rowhead-text">
              <span class="board__rowhead-name">{h.name}</span>
              {#if sub.text || sub.clashText}
                <span class="board__rowhead-sub">
                  {#if sub.clashText}<span class="board__rowhead-clash">{sub.clashText}</span>{/if}{#if sub.clashText && sub.text}{' · '}{/if}{#if sub.text}<span>{sub.text}</span>{/if}
                </span>
              {/if}
            </span>
          </span>
        </div>

        {#if hasPastCol}
          <button
            type="button"
            class="board__pastcell"
            disabled={pastLoading}
            aria-label={earlierLabel || t('planner.past_earlier', locale)}
            onclick={() => void handleEarlier()}
          ></button>
        {/if}

        {#each columns as col (col.kind === 'day' ? `${h.key}:${col.day.day}` : `${h.key}:gap:${col.first.day}`)}
          {#if col.kind === 'day'}
            {@const d = col.day}
            {@const cell = d.cells[rowIdx] ?? { bookings: [], out: [] }}
            {@const conflicts = [...new Set(cell.bookings.flatMap((b) => (b.clash ? [b.clash] : [])))]}
            {@const isOutOnly = cell.bookings.length === 0 && cell.out.length > 0}
            {@const isFree = cell.bookings.length === 0 && cell.out.length === 0}
            <div
              class="board__cell"
              class:board__cell--weekend={d.weekend}
              class:board__cell--today={d.today}
              class:board__cell--past={d.past}
              class:board__cell--selected={openDay === d.day}
              class:board__cell--closed={d.closed && isFree}
              class:board__cell--slim={!col.wide}
              class:conflict={conflicts.length > 0}
              data-testid="board-cell"
              data-day={d.day}
            >
              {#if conflicts.length > 0}
                {#each conflicts as conflict (conflict)}
                  <button
                    type="button"
                    class="board__clash"
                    data-testid="route-clash"
                    aria-expanded={openDay === d.day}
                    onclick={() => onDayOpen?.(d.day)}
                  >{conflict} ›</button>
                {/each}
              {/if}

              {#if cell.bookings.length > 0}
                <div class="board__stack">
                  {#each cell.bookings as item (item.slip.id)}
                    {@render bookingCard(item, h.name, d.day, d.label)}
                  {/each}
                </div>
                {#if cell.out.length > 0}
                  <span class="board__out-inline" data-testid="route-away">
                    {cell.out[0]!.tentative ? t('planner.board_maybe_out', locale) : t('planner.board_unavailable', locale)}
                  </span>
                {/if}
              {:else if isOutOnly}
                {@const away = cell.out[0]!}
                <button
                  type="button"
                  class="board__away"
                  class:board__away--tent={away.tentative}
                  data-testid="route-away"
                  aria-label={`${h.name} · ${d.label} · ${away.label}`}
                  onclick={() => onDayOpen?.(d.day)}
                >
                  <span>{away.tentative ? t('planner.board_maybe_out', locale) : t('planner.board_unavailable', locale)}</span>
                </button>
              {:else}
                <button
                  type="button"
                  class="board__free"
                  aria-label={`${h.name} · ${d.label} · ${t('planner.board_available', locale)}`}
                  onclick={() => onDayOpen?.(d.day)}
                ></button>
              {/if}
            </div>
          {:else}
            <button
              type="button"
              class="board__gapcell"
              aria-label={`${col.first.label} – ${col.last.label}`}
              onclick={() => expandedGaps.add(col.first.day)}
            ></button>
          {/if}
        {/each}
      {/each}
    </div>
  </div>
  {/if}

  {#if openDay}
    <div class="board__opened">
      {@render opened(openDay)}
    </div>
  {/if}
</div>

<style>
  @layer components {
    .board {
      --board-rail: 12.5rem;
      --board-past-col: 3.1rem;
      --board-wide-col: 12.25rem;
      --board-slim-col: 2.85rem;
      --board-gap-col: 3.5rem;
      display: grid;
      gap: var(--space-s);
      min-inline-size: 0;
      font-variant-numeric: tabular-nums;
    }

    .board__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
    }
    .board__count {
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
    }
    .board__controls {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }
    .board__seg {
      display: inline-flex;
      padding: var(--space-2xs);
      border-radius: var(--radius-m);
      background: var(--bg-light);
      border: var(--line-hairline) solid var(--border-color-light);
    }
    .board__seg-btn {
      min-block-size: var(--control-size-s);
      padding: 0 var(--space-s);
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--transition), color var(--transition);
    }
    .board__seg-btn--on {
      background: var(--bg-ultra-light);
      color: var(--heading-color);
      font-weight: 600;
      box-shadow: var(--box-shadow-1);
    }

    /* Horizontally scrollable matrix — strictly contained so page never overflows at 390px. */
    .board__scroll {
      position: relative;
      inline-size: fit-content;
      max-inline-size: 100%;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      -webkit-overflow-scrolling: touch;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
    }
    .board__grid {
      display: grid;
      inline-size: max-content;
    }

    /* Sticky corner & left rail */
    .board__corner,
    .board__rowhead {
      position: sticky;
      inset-inline-start: 0;
      z-index: 2;
      background: var(--bg-ultra-light);
      border-inline-end: var(--line-hairline) solid var(--border-color-dark);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
    }
    .board__corner {
      z-index: 3;
      display: flex;
      align-items: end;
      padding: var(--space-s);
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--text-muted);
      background: var(--bg-light);
      border-block-end-color: var(--border-color-dark);
    }
    .board__rowhead {
      display: flex;
      align-items: flex-start;
      padding: var(--space-s);
      min-block-size: 3.5rem;
      min-inline-size: 0;
    }
    .board__rowhead--nocast {
      background: var(--bg-light);
    }
    .board__rowhead-id {
      display: flex;
      align-items: flex-start;
      gap: var(--space-xs);
      min-inline-size: 0;
      inline-size: 100%;
    }
    .board__rowhead-id :global(.avatar),
    .board__rowhead-id :global(.mark) {
      flex: none;
    }
    .board__rowhead-text {
      display: grid;
      min-inline-size: 0;
      gap: var(--space-2xs);
      padding-block-start: var(--space-2xs);
    }
    .board__rowhead-name {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
      line-height: 1.2;
      overflow-wrap: anywhere;
    }
    .board__rowhead-sub {
      font-size: var(--text-2xs);
      color: var(--text-muted);
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .board__rowhead-clash {
      color: var(--signal-clash);
      font-weight: 600;
    }
    .board__nocast-dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
      inline-size: var(--scope-mark);
      block-size: var(--scope-mark);
      border-radius: var(--radius-circle);
      border: var(--line-hairline) dashed var(--border-color-dark);
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--text-muted);
    }

    /* Sticky top day headers */
    .board__dayhead,
    .board__gaphead {
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      gap: var(--space-2xs);
      /* The cell's own padding (`.board__cell`): the day's label starts on
         the edge of the cards under it. */
      padding: var(--space-xs);
      border: 0;
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-dark);
      background: var(--bg-light);
      font: inherit;
      text-align: start;
      color: var(--text-color);
      cursor: pointer;
      min-block-size: 3.25rem;
    }
    .board__dayhead--slim {
      align-items: center;
      padding-inline: var(--space-2xs);
      text-align: center;
    }
    .board__dayhead--weekend {
      background: var(--bg-box);
    }
    .board__dayhead--past {
      color: var(--text-muted);
    }
    .board__dayhead--today {
      box-shadow: inset 0 calc(-1 * var(--line-thick)) 0 var(--heading-color);
    }
    .board__dayhead--selected {
      background: var(--bg-ultra-light);
      box-shadow: inset 0 calc(-1 * var(--line-thick)) 0 var(--heading-color);
    }
    .board__dayhead--clash .board__num {
      color: var(--signal-clash);
    }
    @media (hover: hover) {
      .board__dayhead:hover,
      .board__gaphead:hover {
        background: var(--bg-hover);
      }
    }
    .board__dayhead-top {
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      min-block-size: 0.9rem;
    }
    .board__month {
      font-size: var(--text-2xs);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: var(--tracking-m);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .board__today-tag {
      font-size: var(--text-2xs);
      font-weight: 600;
      color: var(--heading-color);
      white-space: nowrap;
    }
    .board__closed-tag {
      font-size: var(--text-2xs);
      color: var(--text-muted);
      white-space: nowrap;
    }
    .board__dayhead-date {
      display: flex;
      align-items: baseline;
      gap: var(--space-2xs);
      white-space: nowrap;
    }
    .board__dayhead--slim .board__dayhead-date {
      flex-direction: column;
      align-items: center;
      gap: 0;
    }
    .board__wd {
      font-size: var(--text-2xs);
      color: var(--text-muted);
      text-transform: capitalize;
    }
    .board__num {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
    }
    .board__dayhead--past .board__num {
      color: var(--text-muted);
      font-weight: 500;
    }

    .board__gaphead {
      align-items: center;
      justify-content: center;
      padding-inline: var(--space-2xs);
      color: var(--text-muted);
      background: var(--bg);
    }
    .board__gap-span {
      font-size: var(--text-2xs);
      white-space: nowrap;
    }
    .board__gap-chev {
      font-size: var(--text-xs);
      line-height: 1;
    }

    /* Matrix cells */
    .board__cell {
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      gap: var(--space-2xs);
      padding: var(--space-xs);
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-ultra-light);
      min-inline-size: 0;
      min-block-size: 3.5rem;
    }
    .board__cell--slim {
      padding: var(--space-2xs);
    }
    .board__cell--weekend {
      background: color-mix(in oklch, var(--bg-light) 65%, var(--bg-ultra-light));
    }
    .board__cell--today {
      background: color-mix(in oklch, var(--bg-light) 85%, var(--bg-ultra-light));
    }
    .board__cell--selected {
      background: var(--bg-light);
    }
    .board__cell--past {
      opacity: 0.72;
    }
    .board__cell--closed {
      background-color: var(--bg-light);
      background-image: var(--closed-hatch);
    }
    .board__cell.conflict {
      background: color-mix(in oklch, var(--signal-clash) 6%, var(--bg-ultra-light));
      box-shadow: inset var(--line-thick) 0 0 var(--signal-clash);
    }

    .board__stack {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }

    /* Individual booking card inside a cell */
    .bcard {
      position: relative;
      overflow: hidden;
      display: grid;
      gap: var(--space-2xs);
      inline-size: 100%;
      padding: var(--space-xs) var(--space-xs) var(--space-xs) calc(var(--space-xs) + var(--line-thick));
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      text-align: start;
      text-decoration: none;
      font: inherit;
      cursor: pointer;
      min-inline-size: 0;
      transition: background var(--transition), border-color var(--transition);
    }
    .bcard::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      inline-size: var(--line-thick);
      background: var(--card-accent, var(--border-color-dark));
    }
    .bcard--held {
      border-style: dashed;
      background: transparent;
    }
    .bcard--held::before {
      background: transparent;
      border-inline-start: var(--line-thick) dashed var(--card-accent, var(--border-color-dark));
    }
    .bcard--held .bcard__place {
      font-style: italic;
      font-weight: 500;
    }
    @media (hover: hover) {
      .bcard:hover {
        background: var(--bg-hover);
        border-color: var(--border-color-dark);
      }
    }
    .bcard__top {
      display: flex;
      align-items: flex-start;
      gap: var(--space-xs);
      min-inline-size: 0;
    }
    .bcard__mark {
      display: inline-flex;
      flex: none;
    }
    .bcard__place {
      flex: 1 1 auto;
      min-inline-size: 0;
      font-size: var(--text-xs);
      font-weight: 600;
      color: var(--heading-color);
      line-height: 1.25;
      overflow-wrap: anywhere;
    }
    .bcard__hour {
      flex: none;
      font-size: var(--text-2xs);
      font-weight: 600;
      color: var(--text-color);
      line-height: 1.45;
      white-space: nowrap;
    }
    .bcard__hour--pending {
      color: var(--text-muted);
      font-weight: 400;
    }
    .bcard__sub {
      font-size: var(--text-2xs);
      color: var(--text-muted);
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .bcard__sub--empty {
      color: var(--missing-ink);
    }
    .bcard__due {
      font-size: var(--text-2xs);
      color: var(--missing-ink);
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* Clash button inside cell */
    .board__clash {
      align-self: start;
      padding: var(--space-2xs) var(--space-xs);
      border: 0;
      border-radius: var(--radius-s);
      background: color-mix(in oklch, var(--signal-clash) 12%, transparent);
      color: var(--signal-clash);
      font: inherit;
      font-size: var(--text-2xs);
      font-weight: 600;
      line-height: 1.25;
      text-align: start;
      cursor: pointer;
      max-inline-size: 100%;
    }
    @media (hover: hover) {
      .board__clash:hover {
        background: color-mix(in oklch, var(--signal-clash) 20%, transparent);
      }
    }

    /* Unavailability / Blackout block */
    .board__away {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 100%;
      block-size: 100%;
      min-block-size: var(--touch-target);
      padding: var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background-color: var(--bg-light);
      background-image: var(--closed-hatch);
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-2xs);
      font-weight: 500;
      text-align: center;
      cursor: pointer;
    }
    .board__away--tent {
      border-style: dashed;
      font-style: italic;
    }
    .board__out-inline {
      font-size: var(--text-2xs);
      color: var(--signal-clash);
      font-weight: 500;
    }

    /* Free / available slot — pure clean empty space (dots/dashes reserved for doubts). */
    .board__free {
      display: flex;
      align-items: center;
      justify-content: center;
      inline-size: 100%;
      block-size: 100%;
      min-block-size: var(--touch-target);
      padding: 0;
      border: 0;
      border-radius: var(--radius-s);
      background: transparent;
      cursor: pointer;
    }
    @media (hover: hover) {
      .board__free:hover {
        background: var(--bg-hover);
      }
    }

    .board__gapcell {
      border: 0;
      border-inline-end: var(--line-hairline) solid var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg);
      cursor: pointer;
    }
    @media (hover: hover) {
      .board__gapcell:hover {
        background: var(--bg-hover);
      }
    }

    .board__opened {
      max-inline-size: var(--agenda-measure);
    }

    .board__past-none {
      color: var(--text-faint);
      font-weight: 400;
    }

    .board__pasthead {
      position: sticky;
      inset-block-start: 0;
      z-index: 2;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--space-2xs);
      padding: var(--space-xs) var(--space-2xs);
      border: 0;
      border-inline-end: var(--line-hairline) dashed var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      color: var(--text-muted);
      font-family: var(--font-sans);
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .board__pasthead:disabled {
      cursor: wait;
      opacity: 0.7;
    }
    .board__past-chev {
      font-size: var(--text-s);
      line-height: 1;
    }
    .board__past-word {
      font-size: var(--text-2xs);
      font-weight: 500;
      line-height: 1.1;
      white-space: nowrap;
    }
    .board__pastcell {
      border: 0;
      border-inline-end: var(--line-hairline) dashed var(--border-color-light);
      border-block-end: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      cursor: pointer;
      transition: background var(--transition);
    }
    @media (hover: hover) {
      .board__pasthead:hover,
      .board__pastcell:hover {
        background: var(--bg-hover);
        color: var(--text-color);
      }
    }

    .board__empty {
      margin: 0;
      padding: var(--space-l) var(--space-m);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-muted);
      font-size: var(--text-s);
      text-align: center;
    }

    .board :is(button, a):focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: -2px;
    }

    @media (max-width: 47.999rem) {
      .board {
        --board-rail: 7.5rem;
        --board-past-col: 2.75rem;
        --board-wide-col: 11.25rem;
        --board-slim-col: 3.1rem;
        --board-gap-col: 2.85rem;
      }
      .board__rowhead {
        padding: var(--space-xs);
      }
      .board__rowhead-name {
        font-size: var(--text-xs);
      }
      .board__bar {
        gap: var(--space-xs);
      }
    }
  }
</style>
