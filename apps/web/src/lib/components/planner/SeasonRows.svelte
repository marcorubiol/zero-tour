<script lang="ts">
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import { formatDay, formatMonth, weekdayLabels } from '$lib/datetime';
  import { LOCALE_TAG, t, type Locale } from '$lib/i18n';
  import { accentVarFor } from '$lib/utils/accent';
  import type { SeasonDayColumn, SeasonMonthBlock, SeasonRowsModel } from '$lib/season-rows';
  import type { seasonActivity } from './season-activity';

  interface Props {
    model: SeasonRowsModel;
    activity: ReturnType<typeof seasonActivity>;
    calm?: boolean;
    loading?: boolean;
    locale: Locale;
    onMonth: (ym: { year: number; month: number }) => void;
    onDay: (iso: string) => void;
  }

  let { model, activity, calm = false, loading = false, locale, onMonth, onDay }: Props = $props();
  const tag = $derived(LOCALE_TAG[locale]);
  const weekdays = $derived(weekdayLabels(tag));
  const confirmed = $derived(t('planner.stat_confirmed_one', locale));
  const option = $derived(t('planner.hold_plain', locale));
  const clash = $derived(t('planner.season_clash_one', locale));

  // One stop per date even when several companies share it. The tooltip keeps
  // each company's closures, tours and clashes next to its own name.
  function dayInfo(m: SeasonMonthBlock, d: SeasonDayColumn) {
    const rows = m.rows.filter((r) =>
      r.cells.has(d.day) || r.tour.has(d.day) || r.closed.has(d.day) || r.clashes.has(d.day));
    const marks = activity.days.get(d.iso) ?? [];
    const parts = [formatDay(d.iso, { locale: tag, today: model.todayIso })];
    for (const r of rows) {
      parts.push(r.company.name);
      if (r.clashes.has(d.day)) parts.push(clash);
      if (r.closed.has(d.day)) parts.push(t('planner.bar_closed', locale));
      if (r.tour.has(d.day)) parts.push(t('planner.bar_tour', locale));
      for (const mark of marks) {
        if (mark.project?.workspace_id === r.company.id || (!mark.project && r.cells.has(d.day))) {
          parts.push([mark.project?.name, mark.option ? option : confirmed].filter(Boolean).join(' '));
        }
      }
      parts.push(...(r.cells.get(d.day)?.labels ?? []));
    }
    const tours = rows.flatMap((r) => r.tour.get(d.day) ?? []);
    return {
      marks, label: parts.join(' · '),
      company: rows.find((r) => r.clashes.has(d.day))?.company.id ?? rows[0]?.company.id ?? model.companies[0]?.id,
      clash: rows.some((r) => r.clashes.has(d.day)),
      closed: rows.some((r) => r.closed.has(d.day)),
      tour: tours.length > 0, start: tours.some((v) => v.start), end: tours.some((v) => v.end),
    };
  }

  // The key uses the same inks as the cells. A monthly count can combine
  // several shows, so keep their colours side by side rather than picking one.
  function inks(month?: SeasonMonthBlock, held?: boolean) {
    const marks = month
      ? month.days.flatMap(d => activity.days.get(d.iso) ?? []).filter(mark => mark.option === held)
      : activity.projects.map(project => ({ project }));
    return [...new Set(marks.flatMap(mark => mark.project ? [accentVarFor(mark.project)] : []))].slice(0, 3);
  }

  function monthCountText(m: SeasonMonthBlock): string {
    const parts: string[] = [];
    if (m.confirmed) parts.push(`${m.confirmed} ${m.confirmed === 1 ? confirmed : t('planner.stat_confirmed', locale)}`);
    if (!calm && m.options) parts.push(`${m.options} ${m.options === 1 ? option : t('planner.stat_holds', locale)}`);
    return parts.join(' · ');
  }

  let seasonEl: HTMLDivElement;
  let focused = $state('');
  const active = $derived([focused, model.todayIso].find((iso) => iso >= model.start && iso <= model.end) ?? model.start);
  function move(e: KeyboardEvent) {
    const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 };
    const step = steps[e.key];
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    const current = e.currentTarget as HTMLButtonElement;
    const parent = step ? seasonEl : current.parentElement!;
    const cells = [...parent.querySelectorAll<HTMLButtonElement>('.season__cell')];
    const index = step ? cells.indexOf(current) + step : e.key === 'Home' ? 0 : cells.length - 1;
    e.preventDefault();
    cells[index]?.focus();
  }
</script>

{#snippet sample(held: boolean, month?: SeasonMonthBlock)}
  <span class="season__sample" aria-hidden="true">
    {#each inks(month, held) as ink (ink)}
      <i class="season__mark" class:season__mark--option={held} style:--project={ink}></i>
    {:else}
      <i class="season__mark" class:season__mark--option={held}></i>
    {/each}
  </span>
{/snippet}

<div class="season" class:season--loading={loading} data-testid="planner-season" bind:this={seasonEl}>
  {#if !model.companies.length}
    <p class="season__empty">{t('planner.season_empty', locale)}</p>
  {:else}
    <div class="season__legend">
      {#each activity.projects as project (project.id)}
        <span><IdentityMark mini variant="full" accent={accentVarFor(project)} name={project.name} initials={project.initials} icon={project.icon} markMode={project.mark_mode} markUrl={project.mark_url} markStyle={project.mark_style} slug={project.slug} /></span>
      {/each}
      <span>{@render sample(false)}{confirmed}</span>
      {#if !calm}<span>{@render sample(true)}{option}</span>{/if}
      <span><i class="season__mark season__mark--clash"></i>{clash}</span>
    </div>
    <div class="season__months">
      {#each model.months as m (m.ym)}
        {@const name = formatMonth(m.ym + '-15', tag)}
        {@const heading = name.charAt(0).toUpperCase() + name.slice(1) + ' ' + m.year}
        {@const counts = monthCountText(m)}
        {@const first = (new Date(Date.UTC(m.year, m.month - 1, 1)).getUTCDay() + 6) % 7}
        <section class="season__month" class:season__month--past={m.isPast} class:season__month--current={m.isCurrent}
          aria-label={heading} data-season-month={m.ym}>
          <button type="button" class="season__mbtn" title={[heading, counts].filter(Boolean).join(' · ')}
            onclick={() => onMonth({ year: m.year, month: m.month })}>
            <span>{heading}</span>
            <span class="season__counts visually-hidden">{counts}</span>
            <span class="season__totals" aria-hidden="true">
              {#if m.confirmed}{@render sample(false, m)}{m.confirmed}{/if}
              {#if !calm && m.options}{@render sample(true, m)}{m.options}{/if}
            </span>
          </button>
          <div class="season__days">
            {#each weekdays as word, i (i)}
              <span aria-hidden="true">{word.slice(0, 2)}</span>
            {/each}
            {#each m.days as d (d.day)}
              {@const info = dayInfo(m, d)}
              <button type="button" class="season__cell"
                class:season__cell--busy={info.marks.length > 0}
                class:season__cell--past={d.isPast}
                class:season__cell--today={d.isToday}
                class:season__cell--tour={info.tour}
                class:season__cell--tour-start={info.start}
                class:season__cell--tour-end={info.end}
                class:season__cell--closed={info.closed}
                class:season__cell--clash={info.clash}
                style:grid-column={d.day === 1 ? first + 1 : undefined}
                tabindex={active === d.iso ? 0 : -1}
                title={info.label} aria-label={info.label} aria-current={d.isToday ? 'date' : undefined}
                data-day={d.iso} data-company={info.company}
                onfocus={() => (focused = d.iso)} onkeydown={move} onclick={() => onDay(d.iso)}>
                {d.day}
                {#if info.clash || info.marks.length}
                  <span class="season__marks" aria-hidden="true">
                    {#if info.clash}
                      <span class="season__mark season__mark--clash"></span>
                    {:else}
                      {#each info.marks as mark, i (i)}
                        <span class="season__mark" class:season__mark--option={mark.option}
                          style:--project={accentVarFor(mark.project ?? { slug: info.company })}></span>
                      {/each}
                    {/if}
                  </span>
                {/if}
              </button>
            {/each}
          </div>
        </section>
      {/each}
    </div>
  {/if}
</div>

<style>
  @layer components {
    .season {
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }
    .season--loading { opacity: 0.65; }
    .season__months {
      display: grid;
      gap: var(--space-s);
      grid-template-columns: minmax(0, 1fr);
    }
    @media (min-width: 48rem) {
      .season__months { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (min-width: 64rem) {
      .season__months { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    .season__month {
      display: block;
      padding: var(--space-xs) var(--space-s);
      min-inline-size: 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
    }
    .season__month--current { border-color: var(--border-color-dark); }
    .season__mbtn, .season__cell {
      display: flex;
      align-items: center;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-color);
      cursor: pointer;
    }
    .season__mbtn {
      inline-size: 100%;
      justify-content: space-between;
      gap: var(--space-xs);
      min-block-size: var(--season-cell-block);
      font-size: var(--text-s);
      padding-inline: var(--space-xs);
      font-weight: 600;
      flex-wrap: wrap;
    }
    .season__totals {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);

      color: var(--text-muted);
      font-size: var(--text-xs);
      font-weight: 400;
    }
    .season__sample {
      display: inline-flex;
      gap: var(--line-hairline);
      inline-size: 1.25rem;
    }
    .season__totals .season__sample {
      flex: none;
      inline-size: var(--season-key);
    }
    .season__days {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      text-align: center;
      line-height: 1.25;
    }
    .season__cell {
      position: relative;
      justify-content: center;
      min-block-size: var(--season-cell-block);
      font-size: inherit;
      padding-block-end: var(--line-bar);
    }
    @media (min-width: 64rem) {
      /* Allow six weeks per month and reserve the header, legend and month labels. */
      .season__cell { min-block-size: clamp(1.65em, (100dvh - 26rem) / 18, var(--control-size-s)); }
    }
    .season__days > span { font-size: var(--text-2xs); }
    .season__cell { color: var(--text-muted); }
    .season__cell--busy { color: var(--heading-color); font-weight: 600; }
    .season__cell--tour { background: var(--tour-tray); }
    .season__cell--tour-start { border-start-start-radius: var(--radius-m); border-end-start-radius: var(--radius-m); }
    .season__cell--tour-end { border-start-end-radius: var(--radius-m); border-end-end-radius: var(--radius-m); }
    .season__cell--closed { background: var(--closed-hatch); }
    .season__month--past .season__mbtn, .season__cell--past.season__cell--busy { color: var(--text-muted); }
    .season__cell--today {
      border-radius: var(--radius-s);
      background: var(--surface-focus);
      color: var(--surface-focus-ink);
    }
    @media (hover: hover) {
      .season__cell:not(.season__cell--today):hover, .season__mbtn:hover { background: var(--bg-hover); }
    }
    .season__marks {
      position: absolute;
      inset-inline: 18%;
      inset-block-end: var(--line-hairline);
      display: flex;
      gap: var(--line-hairline);
    }
    .season__mark {
      flex: 1;
      block-size: var(--line-bar);
      border-radius: var(--radius-xs);
      background: var(--project, currentColor);
    }
    .season__mark--option {
      background: none;
      border: var(--line-hairline) solid var(--project, currentColor);
    }
    .season__mark--clash {
      background: var(--signal-clash);
      outline: var(--signal-clash-rule) var(--signal-clash-style) var(--signal-clash);
      outline-offset: var(--line-hairline);
    }
    .season__cell--clash { font-weight: var(--today-weight); }
    .season__legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs) var(--space-m);
      padding-block: var(--space-xs) var(--space-s);
    }
    .season__legend > span {
      max-inline-size: 100%;
      --mark-name-max: 20ch;
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      overflow-wrap: anywhere;
    }
    .season__legend .season__mark { block-size: var(--season-bar); }
    .season__legend .season__mark--clash {
      flex: none;
      inline-size: 1.25rem;
      margin-inline: calc(var(--signal-clash-rule) + var(--line-hairline));
    }
    @media (max-width: 47.999rem) {
      .season__mbtn, .season__cell { min-block-size: var(--touch-target); }
      .season__month { padding-inline: var(--space-xs); }
    }
  }
</style>
