<script lang="ts" module>
  import type { ProjectIdentity } from '$lib/utils/identity';

  export interface ProductionMissingPill {
    text: string;
    urgent: boolean;
  }

  export interface ProductionRowVM {
    id: string;
    day: string;
    dayLabel: string;
    whenLabel: string;
    href: string | null;
    project: ProjectIdentity | null;
    spaceName: string | null;
    city: string;
    venue: string;
    time: string | null;
    missing: ProductionMissingPill[];
    hasUrgent: boolean;
  }
</script>

<script lang="ts">
  /**
   * ProductionBoard — cross-company «Por cerrar» production view living inside
   * Planner Agenda (zero new screens). Shows every upcoming performance in the
   * selected 14-day or 30-day horizon across the active scope that still has
   * open readiness or preparation items, ordered by urgency and proximity.
   * Clicking any row opens its Performance Peek sheet and returns right here.
   */
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import EmptyLine from '$lib/components/EmptyLine.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { t, type Locale } from '$lib/i18n';

  interface Props {
    rows: readonly ProductionRowVM[];
    days: 14 | 30;
    multiCompany: boolean;
    loading?: boolean;
    locale: Locale;
    onChangeDays: (days: 14 | 30) => void;
    onClose: () => void;
  }

  let { rows, days, multiCompany, loading = false, locale, onChangeDays, onClose }: Props = $props();
</script>

<section class="prod" aria-label={t('planner.todo_filter', locale)} data-testid="production-board">
  <header class="prod__bar">
    <div class="prod__summary">
      <strong class="prod__count">
        {rows.length === 1
          ? t('planner.todo_count_one', locale)
          : t('planner.todo_count', locale, { n: rows.length })}
      </strong>
      <div class="prod__horizon" role="group" aria-label={t('planner.todo_filter', locale)}>
        {#each [14, 30] as const as d (d)}
          <button
            type="button"
            class="prod__chip hit"
            class:prod__chip--on={days === d}
            aria-pressed={days === d}
            data-testid={`prod-days-${d}`}
            onclick={() => onChangeDays(d)}
          >{t('planner.todo_days', locale, { n: d })}</button>
        {/each}
      </div>
    </div>
    <button type="button" class="prod__back hit" onclick={onClose}>{t('planner.todo_all', locale)}</button>
  </header>

  {#if loading && rows.length === 0}
    <EmptyLine text={t('desk.loading', locale)} busy />
  {:else if rows.length === 0}
    <div class="prod__empty">
      <EmptyLine text={t('planner.todo_empty', locale, { n: days })}>
        {#if days === 14}
          <button type="button" class="empty-line__act" onclick={() => onChangeDays(30)}>
            {t('planner.todo_try_30', locale)} →
          </button>
        {/if}
      </EmptyLine>
    </div>
  {:else}
    <ul class="prod__list" role="list">
      {#each rows as row (row.id)}
        <li class="prod__item">
          <svelte:element
            this={row.href ? 'a' : 'div'}
            href={row.href ?? undefined}
            class="prod__row"
            class:prod__row--urgent={row.hasUrgent}
            data-testid="production-row"
          >
            <div class="prod__when">
              <span class="prod__day">{row.dayLabel}</span>
              <span class="prod__rel" class:prod__rel--urgent={row.hasUrgent}>{row.whenLabel}</span>
            </div>

            <div class="prod__what">
              {#if row.project}
                <div class="prod__show">
                  <IdentityMark
                    variant="full"
                    size="var(--scope-mark)"
                    accent={accentVarFor(row.project)}
                    name={row.project.name}
                    initials={row.project.initials ?? null}
                    icon={row.project.icon ?? null}
                    markMode={row.project.mark_mode}
                    markUrl={row.project.mark_url}
                    markStyle={row.project.mark_style}
                    slug={row.project.slug}
                    decorative
                  />
                  {#if multiCompany && row.spaceName}
                    <span class="prod__space">{row.spaceName}</span>
                  {/if}
                </div>
              {/if}
              <div class="prod__place">
                <span class="prod__city">{row.city}</span>
                {#if row.venue}<span class="prod__venue">{row.venue}</span>{/if}
                {#if row.time}<span class="prod__time">{row.time}</span>{/if}
              </div>
            </div>

            <div class="prod__missing">
              {#each row.missing as item, i (i)}
                <span class="prod__pill" class:prod__pill--urgent={item.urgent}>
                  <span class="prod__dot" aria-hidden="true"></span>
                  <span>{item.text}</span>
                </span>
              {/each}
            </div>

            <span class="prod__go" aria-hidden="true">›</span>
          </svelte:element>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  @layer components {
    .prod {
      display: grid;
      gap: var(--space-m);
      min-inline-size: 0;
    }

    .prod__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs) var(--space-s);
      padding: var(--space-xs) var(--space-s);
      border-radius: var(--radius-l);
      background: var(--bg-light);
    }

    .prod__summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-s);
    }

    .prod__count {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
    }

    .prod__horizon {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      padding: var(--space-2xs);
      border-radius: var(--radius-circle);
      background: var(--bg-ultra-light);
      border: var(--line-hairline) solid var(--border-color-light);
    }

    .prod__chip {
      appearance: none;
      border: 0;
      border-radius: var(--radius-circle);
      padding: var(--space-2xs) var(--space-s);
      background: transparent;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      cursor: pointer;
      transition: background var(--transition), color var(--transition);
    }
    .prod__chip--on {
      background: var(--heading-color);
      color: var(--bg-ultra-light);
    }
    @media (hover: hover) {
      .prod__chip:not(.prod__chip--on):hover {
        color: var(--heading-color);
      }
    }

    .prod__back {
      appearance: none;
      border: 0;
      background: transparent;
      padding: var(--space-2xs) 0;
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
      cursor: pointer;
    }
    @media (hover: hover) {
      .prod__back:hover {
        color: var(--heading-color);
      }
    }

    .prod__list {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
      overflow: hidden;
    }

    .prod__item + .prod__item {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }

    .prod__row {
      display: grid;
      grid-template-columns: 6.75rem minmax(0, 1.15fr) minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-s) var(--space-m);
      padding: var(--space-m);
      color: var(--text-color);
      text-decoration: none;
      transition: background var(--transition);
    }
    @media (hover: hover) {
      .prod__row:hover {
        background: var(--bg-light);
      }
    }
    .prod__row:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: -2px;
    }

    .prod__when {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .prod__day {
      font-size: var(--text-s);
      font-weight: 600;
      color: var(--heading-color);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .prod__rel {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }
    .prod__rel--urgent {
      color: var(--signal-urgent);
      font-weight: var(--signal-urgent-weight);
    }

    .prod__what {
      display: grid;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .prod__show {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-xs);
      min-inline-size: 0;
      font-size: var(--text-xs);
      font-weight: 600;
      --mark-name-gap: var(--space-xs);
      --mark-name-ink: var(--text-color);
    }
    .prod__space {
      font-weight: 400;
      color: var(--text-muted);
    }
    .prod__space::before {
      content: '·';
      margin-inline-end: var(--space-xs);
      color: var(--text-faint);
    }
    .prod__place {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 var(--space-xs);
      min-inline-size: 0;
    }
    .prod__city {
      font-size: var(--text-m);
      font-weight: 600;
      color: var(--heading-color);
      overflow-wrap: anywhere;
    }
    .prod__venue,
    .prod__time {
      font-size: var(--text-s);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .prod__time {
      font-variant-numeric: tabular-nums;
    }
    .prod__venue::before,
    .prod__time::before {
      content: '·';
      margin-inline-end: var(--space-xs);
      color: var(--text-faint);
    }

    .prod__missing {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .prod__pill {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      padding: var(--space-2xs) var(--space-s);
      border-radius: var(--radius-circle);
      background: var(--bg-light);
      border: var(--line-hairline) solid var(--border-color-light);
      font-size: var(--text-xs);
      color: var(--text-color);
      max-inline-size: 100%;
    }
    .prod__pill--urgent {
      border-color: color-mix(in oklch, var(--signal-urgent) 35%, var(--border-color-light));
      color: var(--signal-urgent-strong, var(--signal-urgent));
    }
    .prod__dot {
      inline-size: var(--dot-s);
      block-size: var(--dot-s);
      border-radius: var(--radius-50);
      background: var(--text-muted);
      flex: none;
    }
    .prod__pill--urgent .prod__dot {
      background: var(--signal-urgent);
    }

    .prod__go {
      font-size: var(--text-l);
      color: var(--text-faint);
      flex: none;
    }

    @media (max-width: 47.999rem) {
      .prod__row {
        grid-template-columns: minmax(0, 1fr) auto;
        gap: var(--space-xs) var(--space-s);
        padding: var(--space-s) var(--space-m);
      }
      .prod__when {
        grid-column: 1;
        display: flex;
        align-items: baseline;
        gap: var(--space-xs);
      }
      .prod__what {
        grid-column: 1;
      }
      .prod__missing {
        grid-column: 1 / -1;
        padding-block-start: var(--space-2xs);
      }
      .prod__go {
        grid-column: 2;
        grid-row: 1 / span 2;
      }
    }
  }
</style>
