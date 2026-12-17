<script lang="ts">
  import MoreGlyph from '$lib/components/MoreGlyph.svelte';
  /**
   * YOUR FACE: your monogram and your rows (`AccountItems`). ADR-349 § 1: on
   * a desktop at the foot of the rail with your name beside it (`named`), its
   * menu up; on a phone at the end of the top bar, its menu down. Drawn at
   * --control-size-xs with the finger's 44px, the presence dot on it.
   */
  import Avatar from '$lib/components/Avatar.svelte';
  import Menu from '$lib/components/Menu.svelte';
  import AccountItems from '$lib/components/shell/AccountItems.svelte';
  import { session } from '$lib/session.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { createQuery } from '@tanstack/svelte-query';
  import { meQueryOptions } from '$lib/nav-queries';
  import { userDisplayName as displayNameFor } from '$lib/utils/identity';

  interface Props {
    /** Current URL's workspace segment — Avatar-name fallback of last resort. */
    workspaceSlug: string;
    /** Workspace the settings link points at (URL's, else the
        user's first workspace). */
    menuWorkspaceSlug: string;
    inSettings: boolean;
    /** Shared with the shell's scope model (see the /app layout). */
    rememberWorkingScope: () => void;
    /** Where the menu opens: up from the rail's foot, down from the phone's bar. */
    direction?: 'up' | 'down';
    /** The rail's foot: your name beside your face, the row the rail's width. */
    named?: boolean;
    /** The network presence count (ADR-204): with someone else on, a dot on
        the monogram, the figure in the trigger's name and a line in the menu. */
    presence?: number | null;
  }

  let {
    workspaceSlug,
    menuWorkspaceSlug,
    inSettings,
    rememberWorkingScope,
    direction = 'down',
    named = false,
    presence = null,
  }: Props = $props();

  const locale = appLocale();

  // Alone is not news (ADR-154): the count includes you. The dot is colour
  // only, so the trigger says it in words too.
  let someoneElse = $derived(presence !== null && presence > 1);
  let triggerLabel = $derived(
    someoneElse
      ? `${t('shell.account_menu', locale)}, ${t('perf.presence_online_other', locale, { n: presence ?? 0 })}`
      : t('shell.account_menu', locale),
  );

  const meQuery = createQuery(meQueryOptions());
  let userDisplayName = $derived(
    displayNameFor($meQuery.data?.full_name, session.user?.name, session.user?.email),
  );
</script>

<Menu
  {direction}
  align={named ? 'start' : 'end'}
  label={triggerLabel}
  triggerClass={named ? 'account-row hit' : 'kebab account hit'}
  triggerAttrs={{ 'data-help-return': '' }}
>
  {#snippet trigger()}
    <Avatar home size="xs" src={$meQuery.data?.avatar_url} name={userDisplayName || session.user?.email || workspaceSlug} signal={someoneElse} />
    {#if named}<span class="account-row__name">{userDisplayName || session.user?.email || ''}</span><span class="account-row__dots" aria-hidden="true"><MoreGlyph /></span>{/if}
  {/snippet}
  {#snippet children({ close })}
    <AccountItems {workspaceSlug} {menuWorkspaceSlug} {inSettings} {rememberWorkingScope} {presence} {close} />
  {/snippet}
</Menu>

<style>
  @layer components-overrides {
    :global(.menu:has(> .menu-header)) {
      inline-size: min(19rem, 100vw - 2 * var(--shell-gutter));
      min-inline-size: 0;
      max-block-size: calc(100dvh - var(--header-height) - var(--space-xxl));
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: var(--space-s);
      border-color: var(--dialog-edge);
      border-radius: var(--radius-xl);
      background: var(--dialog-paper);
      box-shadow: var(--box-shadow-3);
    }
    :global(.menu:has(> .menu-header) :is(.menu__item, .theme-row)) {
      min-block-size: max(var(--control-size-m), var(--touch-target));
      border-radius: var(--radius-m);
      font-weight: 500;
    }
    @media (hover: hover) {
      :global(.menu:has(> .menu-header) .menu__item:hover) {
        background: var(--bg-light);
      }
    }
    /* YOUR FACE (ADR-306, tarea 227): your monogram fills a --control-size-xs
       circle at the field's end; the dot is cut out of the field's paper.
       Open, it turns over like the chip at the island's other end. */
    :global(.kebab.account) {
      inline-size: var(--control-size-xs);
      block-size: var(--control-size-xs);
    }
    /* The house ring's slot takes the field's paper, which the face sits on
       (the page's would draw a halo of another tone round it). */
    /* THE RAIL'S FOOT (ADR-349): your face and your name, one row the rail's
       width, the box's paper under a pointer and while open. */
    :global(.account-row) {
      display: flex;
      align-items: center;
      gap: var(--space-s);
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: max(2.5rem, var(--touch-target));
      padding-inline: var(--space-s);
      border: 0;
      border-radius: var(--radius-m);
      background: none;
      color: var(--text-color);
      font: inherit;
      font-size: var(--text-s);
      text-align: start;
      cursor: pointer;
      transition: background var(--transition);
    }
    @media (hover: hover) {
      :global(.account-row:hover) {
        background: var(--bg-hover);
      }
    }
    :global(.account-row[aria-expanded='true']) {
      background: var(--bg-box);
    }
    :global(.account-row:focus-visible) {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: calc(-1 * var(--focus-width));
    }
    .account-row__name {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
      color: var(--heading-color);
    }
    .account-row__dots {
      flex: none;
      color: var(--text-faint);
      display: flex;
    }
    :global(:is(.kebab.account, .account-row) .avatar) {
      --avatar-size: var(--control-size-xs);
      --avatar-bg: var(--bg-light);
      --avatar-color: var(--text-muted);
      --avatar-paper: var(--bg-ultra-light);
    }
    :global(:is(.kebab.account, .account-row) .avatar-signal) {
      --avatar-signal-ring: var(--bg-ultra-light);
    }
    @media (max-width: 47.999rem) {
      :global(.kebab.account) {
        inline-size: var(--shell-field-size, var(--control-size-s));
        block-size: var(--shell-field-size, var(--control-size-s));
      }
      :global(.kebab.account .avatar) {
        --avatar-size: var(--shell-field-size, var(--control-size-s));
      }
      :global(.kebab.account .avatar--home) {
        box-shadow: inset 0 0 0 var(--line-hairline) var(--border-color-dark);
      }
    }
    :global(.kebab.account[aria-expanded='true'] .avatar) {
      --avatar-bg: var(--heading-color);
      --avatar-color: var(--bg);
    }
    /* Open, the ring turns to a fine ring of title ink: seen with a photo
       too, which the turned-over face alone is not. */
    :global(.kebab.account[aria-expanded='true'] .avatar--home) {
      box-shadow:
        0 0 0 var(--_gap) var(--avatar-paper),
        0 0 0 calc(var(--_gap) + var(--line-thin)) var(--heading-color);
    }
  }
</style>
