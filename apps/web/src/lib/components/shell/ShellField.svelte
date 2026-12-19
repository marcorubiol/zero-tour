<script lang="ts">
  /**
   * The frame's one field: search, on every page of a desktop (ADR-202 § 12,
   * design-system rule 15). «Buscar» opens search across all scopes.
   * The selector at the head of the rail says what you see (S10, ADR-281).
   *
   * It is a door, not an input: pressing it opens the palette (ADR-178), whose
   * first rows with nothing typed are the saved scopes and the recents
   * (ADR-203 § 6).
   *
   * CLEAN SINCE ADR-349 § 1: your face left its end for the foot of the rail
   * (tarea 227 put it here; the rail's foot is its home now), so the field
   * is the lupa, its word and ⌘K. On a phone it is not drawn: the top bar
   * has a lupa of its own (`/app` layout).
   */
  import { onMount } from 'svelte';
  import { appLocale, t } from '$lib/i18n';
  import { isApplePlatform, searchShortcut } from '$lib/platform';

  let { onopen }: { onopen: () => void } = $props();

  const locale = appLocale();
  // «⌘K» on a Mac, «Ctrl K» elsewhere: asked once mounted, so the first
  // paint (and any server one) says the same as the client's first frame.
  let apple = $state(true);
  onMount(() => {
    apple = isApplePlatform(navigator as Navigator & { userAgentData?: { platform?: string } });
  });
  let shortcut = $derived(searchShortcut(apple));
</script>

<search class="field">
  <svg class="field__glass" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="6.2" cy="6.2" r="4.2" />
    <path d="M9.4 9.4 12 12" />
  </svg>
  <button type="button" class="field__open" aria-label={t('shell.search_everything', locale)} aria-keyshortcuts={shortcut.aria} onclick={onopen}>
    <span class="field__label">{t('shell.search', locale)}</span>
    <kbd class="kbd keys field__kbd" aria-hidden="true">{shortcut.label}</kbd>
  </button>
</search>

<style>
  @layer components-overrides {
    /* The field's frame: a soft capsule. Its height
       is the frame's (`--shell-field-size`, the /app layout), its width the
       cell's. One line, always: what does not fit ellipsizes. */
    .field {
      --field-glass: 0.875rem;
      position: relative;
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      overflow: hidden;
      block-size: var(--shell-field-size, auto);
      padding-block: var(--space-xs);
      padding-inline: var(--space-m) var(--space-s);
      border: var(--line-hairline) solid transparent;
      border-radius: var(--radius-circle);
      background: var(--bg-box);
      color: var(--text-muted);
      white-space: nowrap;
      transition: border-color var(--transition);
    }
    /* In dark the box is a point and a half over the canvas: its line says it. */
    :global(:root[data-mode='dark']) .field {
      border-color: var(--border-color-light);
    }
    @media (hover: hover) {
      .field:hover {
        border-color: var(--border-color-dark);
      }
    }
    /* The ring of the field's button is the field's. */
    .field:has(.field__open:focus-visible) {
      border-color: var(--border-color-dark);
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: var(--focus-offset);
    }
    .field__glass {
      flex: none;
      inline-size: var(--field-glass);
      block-size: var(--field-glass);
    }
    .field__open {
      display: flex;
      flex: 1 1 0;
      align-items: center;
      gap: var(--space-s);
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow: hidden;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: text;
    }
    .field__open:focus-visible {
      outline: none;
    }
    /* Every press on the field is this button's. */
    .field__open::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }
    .field__label {
      flex: 1;
      min-inline-size: 0;
      padding-block: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      font-size: var(--text-s);
      color: var(--text-muted);
    }
    /* ⌘K is a keyboard's promise. */
    .field__kbd {
      flex: none;
    }
  }
</style>
