<script lang="ts">
  /**
   * THE RAIL, HYBRID (ADR-349 § 1, Bloque 1). Beside the page from 48 rem,
   * the screen's whole height, in three parts:
   *   - its head, fixed: what you see (`ScopePicker`, the company and its
   *     shows), the time and the day in one quiet line (the way home, Hoy),
   *     and the pulse, Ahora / Siguiente (`RailPulse`), which never changes
   *     height while its answer lands;
   *   - its body, which scrolls: the sections (`LensSwitcher` as `rail`) and,
   *     under them, the active shows of what you see, each with its mark;
   *   - its foot, fixed: Apuntes (with the notes still without a day) and
   *     you (`AccountMenu`, your face and your name, its menu up).
   * The big clock that took a column of its own left with ADR-349: the time
   * is a line of the head now. On a phone there is no rail (ADR-202 § 10).
   */
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { localeWeekdayShort, localeMonthShort, localDayISO } from '$lib/datetime';
  import { appLocale, LOCALE_TAG, t } from '$lib/i18n';
  import RailPulse from './RailPulse.svelte';
  import ScopePicker from './ScopePicker.svelte';
  import AccountMenu from './AccountMenu.svelte';
  import SectionIcon from './SectionIcon.svelte';
  import LensSwitcher from '$lib/components/LensSwitcher.svelte';
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import type { ScopeDoor } from '$lib/scope-door';
  import type { NavLine, NavProject, NavWorkspace } from '$lib/nav';
  import { unplacedNotesQueryOptions } from '$lib/notes-queries';

  interface Props {
    /** THE SHELL'S ONE CLOCK, ticking in the layout. `clockTime` is its
        HH:MM, formatted once. */
    clockNow: Date;
    clockTime: string;
    /** In Settings the pulse (Ahora / Siguiente) says nothing about what is
        on screen: you came to change one thing, not to plan. */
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
    clockNow,
    clockTime,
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

  let clockDay = $derived.by(() => {
    const iso = localDayISO(clockNow);
    return `${localeWeekdayShort(iso, LOCALE_TAG[locale])} ${clockNow.getDate()} ${localeMonthShort(iso, LOCALE_TAG[locale])}`;
  });

  const notesQuery = createQuery(unplacedNotesQueryOptions());
  let notesCount = $derived($notesQuery.data?.items.length ?? 0);

  /** The show on screen: its page, or a page under it (a line). */
  let hereShow = $derived(
    page.params.workspace && /\/project\//.test(page.url.pathname) ? `${page.params.workspace}/${page.params.slug ?? ''}` : '',
  );
  let onNotes = $derived(/^\/app\/notes\/?$/.test(page.url.pathname));
</script>

<aside id="shell-rail" class="rail" aria-label={t('shell.rail_aria', locale)}>
  <div class="rail__head">
    <div class="rail__pick">
      <ScopePicker {door} {workspaces} {projects} {lines} {onpick} />
    </div>
    <!-- THE TIME IS THE WAY HOME, a quiet line now (ADR-349): the hour and
         the day, pressing it goes to Hoy. -->
    <a class="rail__now" href="/app/today">
      <time datetime={clockTime}>{clockTime}</time>
      <span class="rail__day">{clockDay}</span>
    </a>
    {#if !inSettings}
      <div class="rail__pulse"><RailPulse now={clockNow} {locale} /></div>
    {/if}
  </div>

  <div class="rail__body">
    <LensSwitcher variant="rail" />

    {#if shows.shown.length > 0}
      <section class="rail__shows" aria-labelledby="rail-shows-h">
        <h2 class="rail__h" id="rail-shows-h">{t('nav.active_projects', locale)}</h2>
        <ul class="rail__list" role="list">
          {#each shows.shown as p (p.id)}
            {@const here = hereShow === `${p.workspaceSlug}/${p.slug}`}
            <li>
              <a
                class="rail__show"
                class:is-on={here}
                href="/app/{p.workspaceSlug}/project/{p.slug}"
                aria-current={here ? 'page' : undefined}
              >
                <IdentityMark mini accent={p.mark?.accent ?? p.accent} initials={p.mark?.initials} name={p.name} />
                <span class="rail__show-name">{p.name}</span>
              </a>
            </li>
          {/each}
        </ul>
        {#if shows.more}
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
    padding-block: var(--space-s) var(--space-m);
    padding-inline: var(--space-s);
    border-block-end: var(--line-hairline) solid var(--border-color-light);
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
    max-inline-size: 100%;
  }
  .rail__now {
    display: flex;
    align-items: baseline;
    gap: var(--space-xs);
    min-inline-size: 0;
    padding-inline: var(--space-xs);
    color: var(--text-muted);
    font-size: var(--text-s);
    text-decoration: none;
    white-space: nowrap;
  }
  .rail__now time {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    color: var(--heading-color);
  }
  .rail__day {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  @media (hover: hover) {
    .rail__now:hover {
      color: var(--text-color);
    }
  }
  .rail__pulse {
    min-inline-size: 0;
  }

  .rail__body {
    flex: 1 1 auto;
    min-block-size: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: grid;
    align-content: start;
    gap: var(--space-l);
    padding-block: var(--space-m);
    padding-inline: var(--space-s);
  }

  .rail__shows {
    display: grid;
    gap: var(--space-2xs);
  }
  .rail__h {
    margin: 0;
    padding-inline: var(--space-s);
    padding-block-end: var(--space-2xs);
    font-family: var(--font-sans);
    font-size: var(--text-2xs);
    font-weight: 500;
    letter-spacing: var(--tracking-l);
    line-height: 1.4;
    text-transform: uppercase;
    color: var(--text-faint);
  }
  .rail__list {
    display: grid;
    gap: var(--line-hairline);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .rail__show {
    display: flex;
    align-items: center;
    gap: var(--space-s);
    min-inline-size: 0;
    min-block-size: max(2rem, var(--touch-target));
    padding-inline: var(--space-s);
    border-radius: var(--radius-m);
    color: var(--text-muted);
    font-size: var(--text-s);
    text-decoration: none;
    transition:
      background var(--transition),
      color var(--transition);
  }
  .rail__show-name {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rail__show.is-on {
    background: var(--bg-box);
    color: var(--heading-color);
    font-weight: 500;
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
    .rail__notes:hover {
      background: var(--bg-hover);
      color: var(--text-color);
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
    flex: 1;
    min-inline-size: 0;
  }
  .rail__count {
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
  .rail__now:focus-visible,
  .rail__show:focus-visible,
  .rail__notes:focus-visible,
  .rail__all:focus-visible {
    outline: var(--focus-width) solid var(--focus-color);
    outline-offset: calc(-1 * var(--focus-width));
  }
</style>
