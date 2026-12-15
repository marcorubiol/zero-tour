<script lang="ts">
  /**
   * ProjectIdentityPopover (ADR-081) — a monogram trigger that opens the quick
   * identity editor (IdentityQuickPanel) ANCHORED below it: change the monogram
   * + color al momento, "Edit project →" for the rest. Non-modal, light-dismiss.
   *
   * For the anchored case (headers, legend) the panel is position:absolute in a
   * relative wrapper — fine where nothing clips it. The calendar, whose cells
   * clip, opens IdentityQuickPanel itself at a fixed rect instead.
   *
   * Read-only surfaces (or a mark nested in a link) pass editable={false} → just
   * the mark, no trigger.
   */
  import IdentityMark from '$lib/components/IdentityMark.svelte';
  import IdentityQuickPanel from '$lib/components/IdentityQuickPanel.svelte';
  import { accentVarFor } from '$lib/utils/accent';
  import { appLocale, t } from '$lib/i18n';
  import type { EditableProject, IdentitySibling } from '$lib/utils/identity';

  interface Props {
    project: EditableProject;
    /** Other projects in scope — for the monogram + colour collision warnings. */
    siblings?: IdentitySibling[];
    /** Trigger mark size (forwarded to IdentityMark). */
    size?: string;
    /** Trigger variant — 'full' shows the name too (legend chips). */
    variant?: 'compact' | 'full';
    /** Read-only surfaces (or a mark nested in a link): render just the mark. */
    editable?: boolean;
  }

  let { project, siblings = [], size, variant = 'compact', editable = true }: Props = $props();

  let open = $state(false);
  let wrapperEl: HTMLElement | undefined = $state();

  // Light-dismiss: click outside / Escape close the popover.
  $effect(() => {
    if (!open || !wrapperEl) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapperEl?.contains(e.target as Node)) open = false;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open = false;
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  });
</script>

<span class="idpop-wrap" bind:this={wrapperEl}>
  {#if editable}
    <button
      type="button"
      class="idpop-trigger"
      class:idpop-trigger--compact={variant === 'compact'}
      title={t('project.identity_aria', appLocale())}
      aria-haspopup="dialog"
      aria-expanded={open}
      onclick={() => (open = !open)}
    >
      <IdentityMark {variant} accent={accentVarFor(project)} initials={project.initials} icon={project.icon} slug={project.slug} name={project.name} {size} />
      <span class="idpop-pen" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M11.3 2.4a1.6 1.6 0 0 1 2.3 2.3L5.4 12.9l-3 .7.7-3 8.2-8.2Z" />
        </svg>
      </span>
    </button>
  {:else}
    <IdentityMark {variant} accent={accentVarFor(project)} initials={project.initials} icon={project.icon} slug={project.slug} name={project.name} {size} />
  {/if}

  {#if open}
    <div class="idpop-anchor">
      <IdentityQuickPanel {project} {siblings} onclose={() => (open = false)} />
    </div>
  {/if}
</span>

<style>
  @layer components {
    .idpop-wrap {
      position: relative;
      display: inline-flex;
    }

    .idpop-trigger {
      all: unset;
      /* After the unset: the finger's reach hangs from it (Neon B3). */
      position: relative;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: var(--space-2xs);
      border-radius: var(--radius-s);
    }
    .idpop-trigger:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .idpop-pen {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
      opacity: 0;
      transition: opacity var(--transition);
      color: var(--text-muted);
    }
    .idpop-pen svg {
      inline-size: 0.85em;
      block-size: 0.85em;
    }
    .idpop-trigger--compact .idpop-pen {
      position: absolute;
      inset: 0;
      border-radius: var(--radius-s);
      background: color-mix(in oklch, var(--heading-color) 62%, transparent);
      color: var(--bg-ultra-light);
    }
    .idpop-trigger--compact .idpop-pen svg {
      inline-size: 52%;
      block-size: 52%;
    }
    @media (hover: hover) {
      .idpop-trigger:hover .idpop-pen {
        opacity: 1;
      }
    }
    .idpop-trigger:focus-visible .idpop-pen,
    .idpop-trigger[aria-expanded='true'] .idpop-pen {
      opacity: 1;
    }
    @media (hover: none) {
      .idpop-trigger--compact .idpop-pen {
        inset: auto calc(-0.5 * var(--space-2xs)) calc(-0.5 * var(--space-2xs)) auto;
        inline-size: 0.9rem;
        block-size: 0.9rem;
        border-radius: var(--radius-50);
        background: var(--bg-ultra-light);
        color: var(--heading-color);
        box-shadow: 0 0 0 var(--line-hairline) var(--border-color-dark);
        opacity: 1;
      }
      .idpop-trigger--compact .idpop-pen svg {
        inline-size: 0.58rem;
        block-size: 0.58rem;
      }
    }

    .idpop-anchor {
      position: absolute;
      inset-block-start: calc(100% + var(--space-2xs));
      inset-inline-start: 0;
      z-index: var(--z-dropdown);
    }
  }
</style>
