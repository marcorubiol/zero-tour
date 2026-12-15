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
  import { buildProjectIndex, type NavWorkspace } from '$lib/nav';
  import { activeProjectsQueryOptions, workspacesQueryOptions } from '$lib/nav-queries';
  import { companySpaces } from '$lib/scope-picker';
  import { settingsWorkspace } from '$lib/workspace-role';
  import { TEAM_HREF, type ShellSection } from '$lib/shell-nav';
  import LensHeader from '$lib/components/LensHeader.svelte';
  import LensTitle from '$lib/components/LensTitle.svelte';
  import SectionIcon from '$lib/components/shell/SectionIcon.svelte';
  import CalmMark from '$lib/components/shell/CalmMark.svelte';
  import ConceptHint from '$lib/components/ConceptHint.svelte';
  import ThemeToggle from '$lib/components/ThemeToggle.svelte';

  const locale = appLocale();

  const moneyAccess = createQuery(moneyAccessAnyQueryOptions());
  const convAccess = createQuery(conversationAccessQueryOptions());
  const notesQuery = createQuery(unplacedNotesQueryOptions());
  const workspacesQuery = createQuery(workspacesQueryOptions());
  const projectsQuery = createQuery(activeProjectsQueryOptions());

  let notesCount = $derived($notesQuery.data?.items.length ?? 0);
  let workspaces = $derived(($workspacesQuery.data?.items ?? []) as NavWorkspace[]);
  let settingsSlug = $derived.by(() => {
    const projects = buildProjectIndex(workspaces, $projectsQuery.data?.items ?? []);
    const companies = new Set(companySpaces(workspaces, projects).map((w) => w.id));
    return settingsWorkspace(workspaces, workspaces, null, companies)?.slug ?? '';
  });

  type Card = { id: ShellSection; href: string; title: string; hint: string; count?: number };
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
      count: notesCount || undefined,
    });
    return out;
  });
</script>

<svelte:head><title>{docTitle(t('nav.office', locale))}</title></svelte:head>

<div class="office" aria-busy={$workspacesQuery.isPending}>
  <LensHeader>
    {#snippet title()}<LensTitle text={t('nav.office', locale)} />{/snippet}
  </LensHeader>

  <ul class="office__cards" role="list">
    {#each cards as c (c.id)}
      <li>
        <a class="office__card" href={c.href} data-testid="office-{c.id}">
          <span class="office__glyph"><SectionIcon id={c.id} /></span>
          <span class="office__words">
            <span class="office__title">{c.title}</span>
            <span class="office__hint">{c.hint}</span>
          </span>
          {#if c.count}<span class="office__count" aria-hidden="true">{c.count}</span>{/if}
          <span class="office__go" aria-hidden="true">→</span>
        </a>
      </li>
    {/each}
  </ul>

  <div class="office__quiet">
    <span class="office__calm"><CalmMark /><ConceptHint concept="calm" /></span>
    <span class="office__theme"><span>{t('shell.theme_mode', locale)}</span><ThemeToggle variant="plain" /></span>
    {#if settingsSlug}
      <a class="office__settings" href="/app/{settingsSlug}/settings">{t('shell.all_settings', locale)}</a>
    {/if}
  </div>
</div>

<style>
  @layer components {
    .office {
      display: grid;
      gap: var(--space-l);
    }
    .office__cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
      gap: var(--space-s);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .office__card {
      --sicon-size: 1.25rem;
      display: flex;
      align-items: center;
      gap: var(--space-m);
      min-block-size: 4.5rem;
      padding-inline: var(--space-m);
      border: var(--line-hairline) solid var(--border-color-dark);
      border-radius: var(--radius-l);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      text-decoration: none;
      transition:
        border-color var(--transition),
        background var(--transition);
    }
    .office__glyph {
      display: inline-grid;
      place-items: center;
      flex: none;
      inline-size: var(--control-size-m);
      block-size: var(--control-size-m);
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--heading-color);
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
      overflow: hidden;
      color: var(--text-muted);
      font-size: var(--text-xs);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .office__count {
      flex: none;
      min-inline-size: 1.5rem;
      padding-inline: var(--space-xs);
      border-radius: var(--radius-circle);
      background: var(--heading-color);
      color: var(--bg);
      font-size: var(--text-xs);
      font-variant-numeric: tabular-nums;
      line-height: 1.6;
      text-align: center;
    }
    .office__go {
      flex: none;
      color: var(--text-faint);
    }
    @media (hover: hover) {
      .office__card:hover {
        border-color: var(--text-muted);
        background: var(--bg-box);
      }
    }
    .office__card:focus-visible,
    .office__settings:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .office__quiet {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-m) var(--space-l);
      padding-block-start: var(--space-m);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .office__calm,
    .office__theme {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      --hint-reach: var(--control-size-s);
    }
    .office__settings {
      display: inline-flex;
      align-items: center;
      min-block-size: max(var(--control-size-s), var(--touch-target));
      color: var(--text-color);
      text-decoration: none;
    }
  }
</style>
