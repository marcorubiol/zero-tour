<script lang="ts">
  /**
   * AccentSwatchPicker — the accent selector shared by the create and edit
   * dialogs (workspace / project / line). Ten tactile circular swatches drawn
   * in the same OKLCH recipe as `IdentityMark` (`0.46` light / `0.44` dark) so
   * every swatch previews the real badge tone, plus a compact custom-hue bar
   * for any free hue `h<0-360>` and an "Auto" reset back to the slug hash.
   */
  import {
    ACCENT_COUNT,
    PALETTE_HUES,
    accentIndex,
    accentVarFor,
    customAccent,
    customHue,
    isCustomAccent,
  } from '$lib/utils/accent';
  import { appLocale, t } from '$lib/i18n';

  const locale = appLocale();

  interface Props {
    /** Selected accent: "1".."10", a custom hue "h<0-360>", or null for auto. */
    accent?: string | null;
    /** Slug the server would hash when accent is null (auto preview). */
    autoSlug: string;
    /** Accessible name for the picker group, e.g. "Line color". */
    label: string;
    disabled?: boolean;
    /** Visually hide the "Color" legend (kept for screen readers). */
    hideLegend?: boolean;
  }

  let { accent = $bindable(null), autoSlug, label, disabled = false, hideLegend = false }: Props =
    $props();

  const PRESETS = Array.from({ length: ACCENT_COUNT }, (_, i) => ({
    key: String(i + 1),
    token: `var(--accent-${i + 1})`,
    hue: PALETTE_HUES[i],
  }));

  let isCustom = $derived(isCustomAccent(accent));
  let activePreset = $derived(
    isCustom
      ? null
      : accent && /^\d+$/.test(accent)
        ? String((((Number(accent) - 1) % ACCENT_COUNT) + ACCENT_COUNT) % ACCENT_COUNT + 1)
        : String(accentIndex(autoSlug)),
  );
  let hue = $derived(
    isCustom
      ? (customHue(accent) ?? PALETTE_HUES[accentIndex(autoSlug) - 1])
      : PALETTE_HUES[Number(activePreset ?? 1) - 1],
  );
  let currentColor = $derived(
    isCustom
      ? `oklch(var(--accent-custom-l) var(--accent-custom-c) ${hue})`
      : accentVarFor({ slug: autoSlug, accent }),
  );

  let customOpen = $state(false);
  $effect(() => {
    if (isCustom) customOpen = true;
  });

  function pickPreset(key: string) {
    if (disabled) return;
    accent = key;
  }

  function onHueInput(e: Event) {
    if (disabled) return;
    const raw = Number((e.currentTarget as HTMLInputElement).value);
    accent = customAccent(raw);
  }
</script>

<fieldset class="picker">
  <legend class="legend--hidden">{t('ui.color', locale)}</legend>
  <div class="picker__head" class:picker__head--sr={hideLegend}>
    {#if !hideLegend}<span class="eyebrow eyebrow--sub" aria-hidden="true">{t('ui.color', locale)}</span>{/if}
    {#if accent}
      <button type="button" class="picker__auto" onclick={() => (accent = null)} {disabled}>
        {t('project.icon_auto', locale)}
      </button>
    {/if}
  </div>

  <div class="swatches" role="radiogroup" aria-label={label}>
    {#each PRESETS as p (p.key)}
      {@const active = activePreset === p.key}
      <button
        type="button"
        role="radio"
        aria-checked={active}
        aria-label={`${label} ${p.key}`}
        class="swatch"
        class:swatch--active={active}
        style={`--swatch-c: ${p.token}`}
        {disabled}
        onclick={() => pickPreset(p.key)}
      >
        <span class="swatch__dot" aria-hidden="true">
          {#if active}
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3.5 8.5 6.5 11.5 12.5 5" />
            </svg>
          {/if}
        </span>
      </button>
    {/each}
  </div>

  <details class="picker__custom" bind:open={customOpen}>
    <summary class="picker__custom-toggle">
      <span class="picker__custom-dot" style={`--swatch-c: ${currentColor}`} aria-hidden="true"></span>
      <span>{t('ui.color_custom', locale, { hue })}</span>
    </summary>
    <div class="picker__slider-wrap">
      <input
        type="range"
        class="picker__range"
        min="0"
        max="359"
        step="1"
        value={hue}
        aria-label={t('ui.color_custom', locale, { hue })}
        {disabled}
        oninput={onHueInput}
      />
    </div>
  </details>
</fieldset>

<style>
  @layer components {
    .picker {
      container-type: inline-size;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      border: 0;
      padding: 0;
      margin: 0;
    }

    .picker__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
      min-block-size: var(--control-size-xs);
    }
    .picker__head--sr {
      min-block-size: 0;
    }

    .picker > .legend--hidden {
      position: absolute;
      inline-size: var(--line-hairline);
      block-size: var(--line-hairline);
      padding: 0;
      margin: calc(-1 * var(--line-hairline));
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .picker__auto {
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
      white-space: nowrap;
      transition: color var(--transition), background var(--transition);
    }
    @media (hover: hover) {
      .picker__auto:hover:not(:disabled) {
        color: var(--heading-color);
        background: var(--bg-box-hover);
      }
    }
    .picker__auto:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .swatches {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: var(--space-2xs);
      justify-items: center;
    }
    @container (min-width: 24rem) {
      .swatches {
        grid-template-columns: repeat(10, minmax(0, 1fr));
      }
    }

    .swatch {
      --_fill: color-mix(in oklch, var(--swatch-c, var(--accent-1)) 82%, var(--heading-color));
      --_fill: oklch(from var(--swatch-c, var(--accent-1)) 0.46 c h);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: max(var(--control-size-m), var(--touch-target));
      block-size: max(var(--control-size-m), var(--touch-target));
      padding: 0;
      border: 0;
      border-radius: var(--radius-50);
      background: transparent;
      cursor: pointer;
    }
    :global(html[data-mode='dark']) .swatch {
      --_fill: color-mix(in oklch, var(--swatch-c, var(--accent-1)) 78%, var(--bg));
      --_fill: oklch(from var(--swatch-c, var(--accent-1)) 0.44 c h);
    }
    .swatch:disabled {
      opacity: var(--disabled-opacity);
      cursor: default;
    }
    .swatch:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .swatch__dot {
      flex: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 1.75rem;
      block-size: 1.75rem;
      border-radius: var(--radius-50);
      background: var(--_fill);
      color: var(--accent-fg);
      transition: transform var(--transition), box-shadow var(--transition);
    }
    .swatch__dot svg {
      inline-size: 0.95rem;
      block-size: 0.95rem;
      flex: none;
    }
    @media (hover: hover) {
      .swatch:not(.swatch--active):not(:disabled):hover .swatch__dot {
        transform: scale(1.1);
      }
    }
    .swatch--active .swatch__dot {
      box-shadow:
        0 0 0 var(--line-thin) var(--dialog-paper, var(--bg-ultra-light)),
        0 0 0 var(--line-thick) var(--_fill);
    }

    .picker__custom {
      display: grid;
      gap: var(--space-xs);
    }
    .picker__custom-toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--space-xs);
      list-style: none;
      font-size: var(--text-xs);
      font-weight: 500;
      color: var(--text-muted);
      cursor: pointer;
      user-select: none;
      inline-size: fit-content;
      padding-block: var(--space-2xs);
      border-radius: var(--radius-s);
    }
    .picker__custom-toggle::-webkit-details-marker {
      display: none;
    }
    @media (hover: hover) {
      .picker__custom-toggle:hover {
        color: var(--heading-color);
      }
    }
    .picker__custom-toggle:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .picker__custom-dot {
      inline-size: 0.75rem;
      block-size: 0.75rem;
      border-radius: var(--radius-50);
      background: oklch(from var(--swatch-c, var(--accent-1)) 0.46 c h);
      flex: none;
    }
    :global(html[data-mode='dark']) .picker__custom-dot {
      background: oklch(from var(--swatch-c, var(--accent-1)) 0.44 c h);
    }

    .picker__slider-wrap {
      padding-block: var(--space-2xs);
    }

    .picker__range {
      appearance: none;
      -webkit-appearance: none;
      display: block;
      inline-size: 100%;
      block-size: 0.75rem;
      margin: 0;
      border-radius: var(--radius-circle);
      cursor: pointer;
      background: linear-gradient(
        to right,
        oklch(var(--accent-custom-l) var(--accent-custom-c) 0),
        oklch(var(--accent-custom-l) var(--accent-custom-c) 60),
        oklch(var(--accent-custom-l) var(--accent-custom-c) 120),
        oklch(var(--accent-custom-l) var(--accent-custom-c) 180),
        oklch(var(--accent-custom-l) var(--accent-custom-c) 240),
        oklch(var(--accent-custom-l) var(--accent-custom-c) 300),
        oklch(var(--accent-custom-l) var(--accent-custom-c) 360)
      );
    }
    .picker__range:focus-visible {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 4px;
    }
    .picker__range::-webkit-slider-thumb {
      -webkit-appearance: none;
      inline-size: 1.375rem;
      block-size: 1.375rem;
      border-radius: var(--radius-50);
      background: var(--bg-ultra-light);
      border: var(--line-thin) solid var(--heading-color);
      box-shadow: var(--box-shadow-1);
    }
    .picker__range::-moz-range-thumb {
      inline-size: 1.375rem;
      block-size: 1.375rem;
      border-radius: var(--radius-50);
      background: var(--bg-ultra-light);
      border: var(--line-thin) solid var(--heading-color);
      box-shadow: var(--box-shadow-1);
    }
  }
</style>
