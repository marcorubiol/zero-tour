<script lang="ts">
  /**
   * OFICINA (ADR-349 § 1, Bloque 1): the fourth tab of a phone's bar, the
   * door to the rooms that are not the day: Conversaciones, Cuentas, Equipo
   * and Apuntes, each a card a thumb takes whole. Under them, quiet, what the
   * phone's bar no longer carries: Calma, the theme and Ajustes. Usable on a
   * desktop too (the rail lists the same rooms).
   *
   * Each card shows only where its section does (ADR-132, ADR-117, ADR-124):
   * Conversaciones without an explicit «no», Cuentas with an explicit «yes».
   */
  import { createQuery } from '@tanstack/svelte-query';
  import { docTitle } from '$lib/doc-title';
  import { appLocale, t } from '$lib/i18n';
  import { lensOn } from '$lib/lenses.svelte';
  import { moneyAccessAnyQueryOptions } from '$lib/bolo-queries';
  import { conversationAccessQueryOptions } from '$lib/conversation-access';
  import { unplacedNotesQueryOptions } from '$lib/notes-queries';
  import { buildLineIndex, buildProjectIndex, workspacesOnScreen, type NavWorkspace, type RawLine } from '$lib/nav';
  import { activeProjectsQueryOptions, allLinesQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { usePins } from '$lib/stores/pins.svelte';
  import { companySpaces } from '$lib/scope-picker';
  import { SETTINGS_SPACE_KEY, settingsWorkspace } from '$lib/workspace-role';
  import { TEAM_HREF, type ShellSection } from '$lib/shell-nav';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import SectionIcon from '$lib/components/shell/SectionIcon.svelte';
  import CalmMark from '$lib/components/shell/CalmMark.svelte';
  import ConceptHint from '$lib/components/ConceptHint.svelte';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';

  const locale = appLocale();
  const pins = usePins();

  const moneyAccess = createQuery(moneyAccessAnyQueryOptions());
  const convAccess = createQuery(conversationAccessQueryOptions());
  const notesQuery = createQuery(unplacedNotesQueryOptions());
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());
  const linesQuery = createQuery(allLinesQueryOptions());

  let notesCount = $derived($notesQuery.data?.items.length ?? 0);
  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let settingsSlug = $derived.by(() => {
    const projects = buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []);
    const lines = buildLineIndex(workspaces, ($linesQuery.data?.items as RawLine[]) ?? []);
    const onScreen = workspacesOnScreen('', pins.pins, workspaces, lines, projects);
    const companies = new Set(companySpaces(workspaces, projects).map((w) => w.id));
    let lastTeamId: string | null = null;
    try {
      lastTeamId = localStorage.getItem(SETTINGS_SPACE_KEY);
    } catch {
      lastTeamId = null;
    }
    return settingsWorkspace(workspaces, onScreen, lastTeamId, companies)?.slug ?? '';
  });

  type Card = { id: ShellSection; href: string; title: string; hint: string };
  let cards = $derived.by<Card[]>(() => {
    const out: Card[] = [];
    if (lensOn('conversations') && !($convAccess.isSuccess && $convAccess.data?.read === false)) {
      out.push({ id: 'conversations', href: '/app/conversations', title: t('lens.conversations', locale), hint: t('office.conversations_hint', locale) });
    }
    if (lensOn('books') && $moneyAccess.data?.read_money === true) {
      out.push({ id: 'books', href: '/app/books', title: t('lens.money', locale), hint: t('office.books_hint', locale) });
    }
    if (lensOn('conversations')) {
      out.push({ id: 'team', href: TEAM_HREF, title: t('nav.team', locale), hint: t('office.team_hint', locale) });
    }
    out.push({
      id: 'notes',
      href: '/app/notes',
      title: t('nav.notes', locale),
      hint: notesCount > 0 ? t('nav.notes_unplaced', locale, { n: notesCount }) : t('office.notes_hint', locale),
    });
    return out;
  });
</script>

<svelte:head><title>{docTitle(t('nav.office', locale))}</title></svelte:head>

<div class="office" aria-busy={$workspacesQuery.isPending}>
  <LensHeader>
    {#snippet title()}<LensTitle text={t('nav.office', locale)} />{/snippet}
  </LensHeader>

  <div class="office__body">
    <ul class="office__cards" role="list">
      {#each cards as c (c.id)}
        <li>
          <a class="office__card" href={c.href} data-testid="office-{c.id}">
            <span class="office__glyph"><SectionIcon id={c.id} /></span>
            <span class="office__words">
              <span class="office__title">{c.title}</span>
              <span class="office__hint">{c.hint}</span>
            </span>
            <svg class="office__go" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m8 5 5 5-5 5" />
            </svg>
          </a>
        </li>
      {/each}
    </ul>

    <div class="office__quiet">
      <span class="office__calm"><CalmMark /><ConceptHint concept="calm" /></span>
      <span class="office__theme"><span>{t('shell.theme_mode', locale)}</span><ThemeToggle variant="plain" /></span>
      {#if settingsSlug}
        <a class="office__settings" href="/app/{settingsSlug}/settings">
          <span>{t('shell.all_settings', locale)}</span>
          <svg class="office__go" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m8 5 5 5-5 5" />
          </svg>
        </a>
      {/if}
    </div>
  </div>
</div>

<style>
  @layer components {
    .office {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      container: office / inline-size;
      gap: var(--space-l);
    }
    .office__body {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      gap: var(--space-l);
    }
    .office__cards {
      border: var(--line-hairline) solid var(--border-color-subtle);
      border-radius: var(--radius-xl);
      background: var(--bg-ultra-light);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .office__cards li + li {
      border-block-start: var(--line-hairline) solid var(--border-color-subtle);
    }
    .office__card {
      --sicon-size: 1.25rem;
      display: flex;
      align-items: center;
      gap: var(--space-m);
      min-block-size: 4.5rem;
      margin: var(--space-xs);
      padding: var(--space-s) var(--space-m);
      border-radius: var(--radius-l);
      color: var(--text-color);
      text-decoration: none;
      transition: background var(--transition);
    }
    .office__glyph {
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: var(--control-size-m);
      block-size: var(--control-size-m);
      border-radius: var(--radius-l);
      border: var(--line-hairline) solid var(--border-color-subtle);
      background: var(--bg-light);
      color: var(--heading-color);
      transition:
        background var(--transition),
        border-color var(--transition);
    }
    .office__words {
      display: grid;
      flex: 1;
      gap: var(--space-2xs);
      min-inline-size: 0;
    }
    .office__title {
      color: var(--heading-color);
      font-size: var(--text-m);
      font-weight: 600;
    }
    .office__hint {
      color: var(--text-muted);
      font-size: var(--text-s);
      overflow-wrap: anywhere;
    }
    .office__go {
      flex: none;
      color: var(--text-faint);
      transition:
        color var(--transition),
        transform var(--duration-fast) var(--ease-snappy);
    }
    @media (hover: hover) {
      .office__card:hover {
        background: var(--bg-light);
      }
      .office__card:hover .office__glyph {
        background: var(--bg-ultra-light);
        border-color: var(--border-color-dark);
      }
      .office__card:hover .office__go {
        color: var(--heading-color);
        transform: translateX(2px);
      }
    }
    .office__card:focus-visible,
    .office__settings:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .office__quiet {
      display: grid;
      padding-inline: var(--space-m);
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .office__quiet > * {
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding-block: var(--space-s);
      justify-content: space-between;
      --calm-pad: 0;
    }
    .office__quiet > * + * {
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .office__calm,
    .office__theme {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      --hint-reach: var(--control-size-s);
    }
    /* The toggle is a 32 px target around a small glyph: it bleeds its own
       margin, so the glyph ends on the row's edge like the «i» above and the
       chevron below (design-system § 25). */
    .office__theme :global(.theme-toggle) {
      margin-inline-end: calc((1rem - var(--control-size-s)) / 2);
    }
    .office__settings {
      display: inline-flex;
      align-items: center;
      font-weight: 600;
      color: var(--text-color);
      text-decoration: none;
      transition: color var(--transition);
    }
    @media (hover: hover) {
      .office__settings:hover {
        color: var(--text-muted);
      }
    }
    @container office (width < 21rem) {
      .office__card {
        gap: var(--space-s);
        padding-inline: var(--space-xs);
      }
      .office__title {
        overflow-wrap: anywhere;
      }
    }
    @container office (width >= 44rem) {
      .office__body {
        grid-template-columns: minmax(0, 2fr) minmax(15rem, 1fr);
        gap: var(--space-xl);
      }
      .office__quiet {
        padding-inline: var(--space-l) 0;
        border-inline-start: var(--line-hairline) solid var(--border-color-light);
      }
    }
  }
</style>
