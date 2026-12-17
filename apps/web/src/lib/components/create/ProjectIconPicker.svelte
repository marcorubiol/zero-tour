<script lang="ts">
  /**
   * ProjectIconPicker — 12 curated geometric live-arts icons + "Auto" reset.
   * Used inside `EditProjectDialog`.
   */
  import ProjectIconSvg from '$lib/components/ProjectIconSvg.svelte';
  import { PROJECT_ICONS, autoProjectIcon, type ProjectIconId } from '$lib/project-icon';
  import { appLocale, t } from '$lib/i18n';

  interface Props {
    /** Stored icon key, or null for deterministic auto-assignment. */
    icon?: string | null;
    /** Seed (slug or name) used to show which icon "Auto" resolves to. */
    autoSeed: string;
    /** Current preview accent CSS value (`var(--accent-N)` or `oklch(...)`). */
    accent: string;
    disabled?: boolean;
  }

  let { icon = $bindable(null), autoSeed, accent, disabled = false }: Props = $props();

  const locale = appLocale();
  let resolved = $derived(icon ?? autoProjectIcon(autoSeed));

  const ICON_LABEL: Record<ProjectIconId, string> = {
    peaks: 'project.icon_peaks',
    grid: 'project.icon_grid',
    pulse: 'project.icon_pulse',
    stage: 'project.icon_stage',
    compass: 'project.icon_compass',
    sun: 'project.icon_sun',
    wave: 'project.icon_wave',
    spark: 'project.icon_spark',
    route: 'project.icon_route',
    rings: 'project.icon_rings',
    prism: 'project.icon_prism',
    note: 'project.icon_note',
  };

  function pick(id: ProjectIconId) {
    if (disabled) return;
    icon = id;
  }
</script>

<fieldset class="icon-picker" style={`--c: ${accent}`}>
  <legend class="visually-hidden">{t('project.icon', locale)}</legend>
  <div class="icon-picker__head">
    <span class="eyebrow eyebrow--sub" aria-hidden="true">{t('project.icon', locale)}</span>
    {#if icon !== null}
      <button
        type="button"
        class="icon-picker__auto"
        {disabled}
        onclick={() => (icon = null)}
      >{t('project.icon_auto', locale)}</button>
    {/if}
  </div>

  <div class="icon-picker__grid" role="radiogroup" aria-label={t('project.icon', locale)}>
    {#each PROJECT_ICONS as id (id)}
      {@const active = resolved === id}
      <button
        type="button"
        role="radio"
        aria-checked={active}
        aria-label={t(ICON_LABEL[id], locale)}
        class="icon-picker__btn"
        class:icon-picker__btn--active={active}
        data-icon={id}
        {disabled}
        onclick={() => pick(id)}
      >
        <ProjectIconSvg icon={id} class="icon-picker__svg" />
      </button>
    {/each}
  </div>
</fieldset>

<style>
  @layer components {
    .icon-picker {
      container-type: inline-size;
      border: 0;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .icon-picker__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      min-block-size: var(--control-size-xs);
    }

    .icon-picker__auto {
      font: inherit;
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
      background: transparent;
      border: 0;
      padding: var(--space-2xs) var(--space-xs);
      margin-inline-end: calc(-1 * var(--space-xs));
      border-radius: var(--radius-s);
      cursor: pointer;
      transition: color var(--transition), background var(--transition);
    }
    @media (hover: hover) {
      .icon-picker__auto:hover:not(:disabled) {
        color: var(--heading-color);
        background: var(--bg-box-hover);
      }
    }
    .icon-picker__auto:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .icon-picker__grid {
      display: grid;
      grid-template-columns: repeat(6, minmax(0, 1fr));
      gap: var(--space-xs);
    }
    @container (max-width: 19rem) {
      .icon-picker__grid {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }

    .icon-picker__btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 100%;
      min-block-size: max(var(--control-size-m), var(--touch-target));
      aspect-ratio: 1;
      padding: 0;
      border-radius: var(--radius-m);
      border: var(--line-hairline) solid var(--border-color-light);
      background: var(--bg-light);
      color: var(--text-muted);
      cursor: pointer;
      transition:
        background var(--transition),
        border-color var(--transition),
        color var(--transition),
        box-shadow var(--duration-fast) var(--ease-snappy),
        transform var(--duration-fast) var(--ease-snappy);
    }
    @media (hover: hover) {
      .icon-picker__btn:not(.icon-picker__btn--active):not(:disabled):hover {
        border-color: var(--border-color-dark);
        background: var(--bg-ultra-light);
        color: var(--heading-color);
        box-shadow: var(--shadow-card-rest);
        transform: translateY(-1px);
      }
    }
    .icon-picker__btn--active {
      background: color-mix(in oklch, var(--c, var(--accent-1)) 82%, var(--heading-color));
      background: linear-gradient(
        160deg,
        oklch(from var(--c, var(--accent-1)) 0.50 c h),
        oklch(from var(--c, var(--accent-1)) 0.42 c h)
      );
      border-color: transparent;
      color: var(--accent-fg);
      box-shadow:
        var(--shadow-enamel),
        0 0 0 var(--line-thin) var(--dialog-paper, var(--bg-ultra-light)),
        0 0 0 var(--line-thick) oklch(from var(--c, var(--accent-1)) 0.46 c h);
    }
    :global(html[data-mode='dark']) .icon-picker__btn--active {
      background: color-mix(in oklch, var(--c, var(--accent-1)) 78%, var(--bg));
      background: linear-gradient(
        160deg,
        oklch(from var(--c, var(--accent-1)) 0.48 c h),
        oklch(from var(--c, var(--accent-1)) 0.39 c h)
      );
      color: var(--accent-fg);
      box-shadow:
        var(--shadow-enamel),
        0 0 0 var(--line-thin) var(--dialog-paper, var(--bg-ultra-light)),
        0 0 0 var(--line-thick) oklch(from var(--c, var(--accent-1)) 0.44 c h);
    }
    .icon-picker__btn:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .icon-picker__btn :global(.icon-picker__svg) {
      inline-size: 1.375rem;
      block-size: 1.375rem;
      flex: none;
    }
  }
</style>
