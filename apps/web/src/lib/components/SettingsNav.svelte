<script module lang="ts">
  import type { NavWorkspace } from '$lib/nav';
  import { managesSpaceIn, settingsSectionsFor } from '$lib/workspace-role';

  /**
   * Types and section catalog live in module scope so they can be
   * imported by the settings page (`import type { SectionId }`). Svelte
   * 5 requires `export type` to sit in `<script module>`.
   */
  export type SectionId =
    | 'profile'
    | 'calendar'
    | 'workspaces'
    | 'space'
    | 'lenses'
    | 'tags'
    | 'facets'
    | 'facet-packages'
    | 'facet-people'
    | 'mail';

  type Section = {
    id: SectionId;
    /** i18n key; resolved with t() where the label is drawn. */
    labelKey: string;
    danger?: boolean;
    /** A page of a section split in several (136): drawn under it, and its crumb. */
    parent?: SectionId;
  };

  export const SECTIONS: Section[] = [
    { id: 'profile', labelKey: 'settings.nav_profile' },
    { id: 'calendar', labelKey: 'settings.nav_calendar' },
    { id: 'workspaces', labelKey: 'settings.nav_workspaces' },
    { id: 'space', labelKey: 'settings.nav_space' },
    { id: 'lenses', labelKey: 'settings.nav_lenses' },
    { id: 'tags', labelKey: 'settings.nav_tags' },
    { id: 'facets', labelKey: 'settings.nav_facets' },
    { id: 'facet-packages', labelKey: 'settings.nav_facet_packages', parent: 'facets' },
    { id: 'facet-people', labelKey: 'settings.nav_facet_people', parent: 'facets' },
    { id: 'mail', labelKey: 'settings.nav_mail' },
    // Notifications, Billing and Danger zone are hidden: every control in
    // them kept nothing (a mocked card, switches with no writer, buttons
    // with no handler). Each comes back with the first control that saves.
  ];

  /** What is the person's own in any space, whatever their role in it. */
  export const PERSONAL_SECTIONS: readonly SectionId[] = ['profile', 'calendar'];

  /** What only who manages the space changes: a member would find one line saying so. */
  export const ADMIN_SECTIONS: readonly SectionId[] = ['facet-people'];

  /**
   * The sections the space in the URL offers whoever looks: all of them,
   * except in a space they are a guest of (a bolo invitation), where only
   * the personal sections are theirs, profile and calendar (`PERSONAL_SECTIONS`,
   * ADR-241; `$lib/workspace-role`).
   */
  export function offeredSections(workspace: Pick<NavWorkspace, 'my_role'> | null | undefined): Section[] {
    const ids = settingsSectionsFor(workspace, SECTIONS.map((s) => s.id), PERSONAL_SECTIONS);
    const admin = managesSpaceIn(workspace);
    return SECTIONS.filter((s) => ids.includes(s.id) && (admin || !ADMIN_SECTIONS.includes(s.id)));
  }

  /** The ids of sections that were folded into another: old links still land (ADR-156). */
  const FOLDED: Readonly<Record<string, SectionId>> = { privacy: 'space', languages: 'space' };

  /** A `?section=` that is not (or no longer) a section, or not one this space offers, lands on Profile. */
  export function sectionOf(id: SectionId): Section | undefined {
    return SECTIONS.find((s) => s.id === id);
  }

  /**
   * The crumbs above a section's title: «Ajustes», and the section it is a
   * page of when it has one. The menu has no groups, so the crumb has none (136).
   */
  export function settingsCrumbs(id: SectionId, label: (key: string) => string): { label: string }[] {
    const parent = sectionOf(id)?.parent;
    const parentSection = parent ? sectionOf(parent) : undefined;
    return [
      { label: label('settings.title') },
      ...(parentSection ? [{ label: label(parentSection.labelKey) }] : []),
    ];
  }

  export function sectionFrom(param: string | null, offered: readonly Section[] = SECTIONS): SectionId {
    const id = (param && FOLDED[param]) || param;
    return offered.some((s) => s.id === id) ? (id as SectionId) : 'profile';
  }
</script>

<script lang="ts">
  /**
   * SettingsNav — sidebar nav for Settings. Renders in place of <Plaza />
   * when the user is in /app/[ws]/settings/, from 1024 up; under it the shell
   * hides it and the page shows the same sections as a dropdown
   * (SettingsSectionSelect).
   *
   * Active section is driven by the `?section=` query param so the URL
   * is shareable, survives refresh, and the nav state stays in sync
   * across the sidebar (this component) and the main panel (settings
   * page).
   */

  import { personGlyph } from '$lib/components/Avatar.svelte';
  import { companyDrawing } from '$lib/components/ChatMonogram.svelte';
  import SectionIcon from '$lib/components/shell/SectionIcon.svelte';
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { t, appLocale } from '$lib/i18n';
  import { workspacesQueryOptions } from '$lib/nav-queries';

  const locale = appLocale();

  let workspaceSlug = $derived(page.params.workspace ?? '');
  const workspacesQuery = createQuery(workspacesQueryOptions());
  let offered = $derived(
    offeredSections($workspacesQuery.data?.items.find((w) => w.slug === workspaceSlug)),
  );
  let active = $derived<SectionId>(
    sectionFrom(page.url.searchParams.get('section'), offered),
  );

  function hrefFor(id: SectionId): string {
    return `/app/${workspaceSlug}/settings?section=${id}`;
  }
</script>

{#snippet sectionGlyph(id: SectionId)}
  {#if id === 'profile'}
    {@render personGlyph()}
  {:else if id === 'calendar'}
    <SectionIcon id="planner" />
  {:else if id === 'workspaces'}
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m2 7 10-5 10 5-10 5z" fill="currentColor" fill-opacity=".12" />
      <path d="m2 12 10 5 10-5M2 17l10 5 10-5" />
    </svg>
  {:else if id === 'space'}
    <svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {@render companyDrawing()}
    </svg>
  {:else if id === 'lenses'}
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="6" cy="8" r="4.6" />
      <circle cx="10" cy="8" r="4.6" />
    </svg>
  {:else if id === 'tags'}
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 3.5A1.5 1.5 0 0 1 3.5 2H8l6 6-6 6-6-6Z" />
      <circle cx="5.15" cy="5.15" r="1" stroke="none" fill="currentColor" />
    </svg>
  {:else if id === 'facets'}
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.32" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M1.5 6 5 2.5h6L14.5 6 8 14zM1.5 6h13M6 6l2 8 2-8" />
    </svg>
  {:else if id === 'mail'}
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="1.5" y="3" width="13" height="10" rx="1.7" />
      <path d="m2 4.2 6 4.6 6-4.6" />
    </svg>
  {/if}
{/snippet}

<nav class="set-nav" aria-label={t('settings.nav_aria', locale)}>
  <p class="eyebrow set-nav__eyebrow">{t('settings.title', locale)}</p>

  <ul class="set-nav__list" role="list">
    {#each offered as s (s.id)}
      <li>
        <a
          href={hrefFor(s.id)}
          class={[
            'set-nav__item',
            active === s.id && 'is-active',
            s.danger && 'is-danger',
            s.parent && 'is-child',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-current={active === s.id ? 'page' : undefined}
        >
          <span class="set-nav__glyph" aria-hidden="true">{@render sectionGlyph(s.id)}</span>
          <span class="set-nav__label">{t(s.labelKey, locale)}</span>
        </a>
      </li>
    {/each}
  </ul>
</nav>

<style>
  @layer components {
    .set-nav {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .set-nav__eyebrow {
      margin: 0;
      padding-inline: var(--space-s);
    }

    .set-nav__list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: var(--line-hairline);
    }

    .set-nav__item {
      display: grid;
      grid-template-columns: 1.125rem 1fr;
      gap: var(--space-s);
      align-items: center;
      padding-block: var(--space-xs);
      padding-inline: var(--space-s);
      border-radius: var(--radius-s);
      color: var(--text-muted);
      font-size: var(--text-s);
      text-decoration: none;
      transition: background var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .set-nav__item:hover {
        background: var(--bg-hover);
        color: var(--text-color);
      }
    }
    .set-nav__item.is-active {
      background: var(--bg-active);
      color: var(--text-color);
      box-shadow: inset var(--line) 0 0 var(--text-color);
      font-weight: 500;
    }
    /* A page of a split section sits under it, one step in. */
    .set-nav__item.is-child {
      padding-inline-start: calc(var(--space-s) * 2);
    }
    .set-nav__item.is-danger {
      color: var(--signal-error);
    }
    .set-nav__item.is-danger.is-active {
      background: var(--signal-error-wash);
      box-shadow: inset var(--line) 0 0 var(--signal-error);
    }
    .set-nav__glyph {
      display: grid;
      place-items: center;
      font-size: var(--text-m);
      --sicon-size: 1em;
      color: var(--text-faint);
    }
    .set-nav__item.is-active .set-nav__glyph {
      color: var(--text-color);
    }
    .set-nav__item.is-danger .set-nav__glyph {
      color: var(--signal-error);
    }
  }
</style>
