<script lang="ts">
  /**
   * Appearance settings (192): five token-only themes + light/dark/system mode
   * and a custom primary hue picker. Pure client preferences (`localStorage`).
   */
  import BlockHead from '$lib/components/BlockHead.svelte';
  import Segmented from '$lib/components/Segmented.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { USER_THEMES, useTheme, type ThemeId, type ThemeMode } from '$lib/theme.svelte';

  const locale = appLocale();
  const theme = useTheme();

  const modes: { value: ThemeMode; label: string }[] = [
    { value: 'light', label: t('ui.theme_light', locale) },
    { value: 'system', label: t('ui.theme_auto', locale) },
    { value: 'dark', label: t('ui.theme_dark', locale) },
  ];

  type UserTheme = (typeof USER_THEMES)[number];

  const LABEL_KEYS: Record<UserTheme, string> = {
    'editorial-sobrio': 'settings.theme_standard',
    monocromo: 'settings.theme_mono',
    punk: 'settings.theme_punk',
    teatro: 'settings.theme_stage',
    custom: 'settings.theme_custom',
  };

  const SWATCH_VARS: Record<UserTheme, string> = {
    'editorial-sobrio': 'var(--swatch-editorial)',
    monocromo: 'var(--swatch-monocromo)',
    punk: 'var(--swatch-punk)',
    teatro: 'var(--swatch-teatro)',
    custom: 'var(--swatch-custom)',
  };

  const HUE_PRESETS = [275, 25, 150, 235, 70, 325] as const;

  function pickTheme(id: ThemeId) {
    theme.setTheme(id);
  }
</script>

<section class="set-group" data-testid="appearance-setting">
  <BlockHead title={t('settings.appearance_title', locale)} />
  <div class="set-group__body">
    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('shell.theme_mode', locale)}</div>
        <div class="set-row__hint">{t('settings.appearance_mode_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl set-theme__mode">
        <Segmented
          options={modes}
          value={theme.mode}
          ariaLabel={t('shell.theme_mode', locale)}
          onchange={(mode) => theme.setMode(mode)}
        />
      </div>
    </div>

    <div class="set-row">
      <div class="set-row__lead">
        <div class="set-row__label">{t('settings.theme_label', locale)}</div>
        <div class="set-row__hint">{t('settings.theme_hint', locale)}</div>
      </div>
      <div class="set-row__ctrl set-theme__ctrl">
        <fieldset class="set-theme__list">
          <legend class="visually-hidden">{t('settings.theme_label', locale)}</legend>
          {#each USER_THEMES as id (id)}
            {@const active = theme.theme === id}
            <label class="set-theme__item" class:set-theme__item--active={active} data-testid={`theme-option-${id}`}>
              <input
                type="radio"
                name="app-theme"
                value={id}
                checked={active}
                class="visually-hidden"
                onchange={() => pickTheme(id)}
              />
              <span class="set-theme__dot" style:background={SWATCH_VARS[id]} aria-hidden="true"></span>
              <span>{t(LABEL_KEYS[id], locale)}</span>
            </label>
          {/each}
        </fieldset>

        {#if theme.theme === 'custom'}
          <div class="set-theme__custom">
            <label class="set-theme__slider-wrap">
              <span class="set-theme__slider-label">{t('settings.theme_hue', locale)}</span>
              <input
                type="range"
                min="0"
                max="359"
                step="1"
                value={theme.hue}
                class="set-theme__slider"
                oninput={(e) => theme.setHue(Number((e.currentTarget as HTMLInputElement).value))}
                data-testid="theme-hue-slider"
              />
              <span class="set-theme__deg">{theme.hue}°</span>
            </label>
            <div class="set-theme__presets">
              {#each HUE_PRESETS as h (h)}
                {@const on = Math.abs(theme.hue - h) <= 5}
                <button
                  type="button"
                  class="set-theme__preset"
                  class:set-theme__preset--active={on}
                  aria-pressed={on}
                  aria-label={t('settings.theme_hue_preset', locale, { name: t(`settings.theme_hue_${h}`, locale), deg: h })}
                  title={t(`settings.theme_hue_${h}`, locale)}
                  style:--preset-hue={h}
                  onclick={() => theme.setHue(h)}
                >
                  <span class="set-theme__preset-swatch" aria-hidden="true"></span>
                </button>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    </div>
  </div>
</section>

<style>
  @layer components {
    .set-theme__mode :global(.seg) {
      inline-size: 100%;
    }
    .set-theme__mode :global(.seg__opt) {
      flex: 1;
      justify-content: center;
      padding-inline: var(--space-xs);
      min-block-size: max(var(--control-size-s), var(--touch-target));
    }
    .set-theme__mode :global(.seg__opt:has(:checked)) {
      font-weight: 600;
    }
    .set-theme__ctrl {
      flex-direction: column;
      align-items: stretch;
    }

    /* Columns, not a wrapping row: each wrapped line grew on its own and the
       cards of two lines never shared an edge. */
    .set-theme__list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(8rem, 1fr));
      gap: var(--space-xs);
      margin: 0;
      padding: 0;
      border: 0;
      min-inline-size: 0;
      inline-size: 100%;
    }

    .set-theme__item {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
      min-block-size: max(var(--control-size-m), var(--touch-target));
      padding-block: var(--space-xs);
      padding-inline: var(--space-s);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font-size: var(--text-s);
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition);
    }

    @media (hover: hover) {
      .set-theme__item:hover {
        background: var(--bg-hover);
        border-color: var(--border-color-dark);
      }
    }
    .set-theme__item:has(:focus-visible) {
      outline: var(--focus-width) solid var(--focus-color);
      outline-offset: 2px;
    }

    .set-theme__item--active {
      border-color: var(--text-color);
      background: var(--bg-light);
      font-weight: 600;
    }

    .set-theme__dot {
      inline-size: var(--dot-m);
      block-size: var(--dot-m);
      border-radius: var(--radius-circle);
      border: var(--line-hairline) solid var(--border-color-dark);
      flex-shrink: 0;
    }

    .set-theme__custom {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      padding-block-start: var(--space-xs);
    }

    .set-theme__slider-wrap {
      display: flex;
      align-items: center;
      gap: var(--space-s);
    }

    .set-theme__slider-label {
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    .set-theme__slider {
      flex: 1 1 10rem;
      accent-color: var(--tone-primary-accent);
    }

    .set-theme__deg {
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      color: var(--text-muted);
      min-inline-size: 3ch;
      text-align: end;
    }

    .set-theme__presets {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }

    /* A preset is its colour, not its degree: the swatch drawn with the same
       recipe as «A tu color» (--swatch-l, --swatch-c), its name in the label. */
    .set-theme__preset {
      display: inline-grid;
      place-items: center;
      inline-size: max(var(--control-size-m), var(--touch-target));
      block-size: max(var(--control-size-m), var(--touch-target));
      padding: 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-circle);
      background: transparent;
      cursor: pointer;
    }

    .set-theme__preset-swatch {
      inline-size: var(--control-size-xs);
      block-size: var(--control-size-xs);
      border-radius: var(--radius-circle);
      background: oklch(var(--swatch-l) var(--swatch-c) var(--preset-hue));
    }

    @media (hover: hover) {
      .set-theme__preset:hover {
        border-color: var(--border-color-dark);
      }
    }

    .set-theme__preset--active {
      border-color: var(--text-color);
      box-shadow: inset 0 0 0 var(--line-hairline) var(--text-color);
    }
  }
</style>
