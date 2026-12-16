<script lang="ts">
  /**
   * Calma (ADR-229) is flat at rest and filled when active. The shell
   * also listens for the C key.
   * Its box is a contract (ADR-303): the frame that draws it says its height
   * and shape (`--calm-size`, `--calm-radius`, `--calm-pad`); the rail keeps
   * the defaults, the phone's bar makes it a pill of its controls' height.
   */
  import { appLocale, t } from '$lib/i18n';
  import { useCalm } from '$lib/stores/calm.svelte';

  const calm = useCalm();
  const locale = appLocale();
</script>

<button type="button" class="calmmark" aria-pressed={calm.on} aria-keyshortcuts="C" onclick={() => calm.toggle()}
  ><svg class="calmmark__icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="miter" aria-hidden="true"
    ><path d="M2.5 5h11M4.5 8h7M6 11h4" /></svg
  ><span>{t('calm.mark_aria', locale)}</span></button
>

<style>
  @layer components {
    .calmmark {
      position: relative;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-xs);
      flex: none;
      block-size: var(--calm-size, var(--control-size-s));
      padding: 0 var(--calm-pad, var(--space-s));
      border: var(--line-hairline) solid transparent;
      border-radius: var(--calm-radius, var(--radius));
      background: transparent;
      color: var(--text-muted);
      font-size: var(--text-s);
      font-weight: 500;
      line-height: 1;
      white-space: nowrap;
      cursor: pointer;
      transition:
        color var(--transition),
        background var(--transition),
        border-color var(--transition);
    }
    .calmmark__icon {
      flex: none;
      opacity: 0.8;
    }
    /* The finger's target grows past the drawn box, never the box. */
    .calmmark::before {
      content: '';
      position: absolute;
      /* From the padding box, which a 1 px border would shave (Neon B3). */
      inset-block: min(0px, calc((100% - var(--touch-target)) / 2));
      inset-inline: min(0px, calc((100% - var(--touch-target)) / 2));
    }
    @media (hover: hover) {
      .calmmark:hover {
        color: var(--text-color);
        background: var(--bg-box);
      }
    }
    .calmmark[aria-pressed='true'] {
      background: var(--heading-color);
      border-color: var(--heading-color);
      color: var(--bg);
    }
  }
</style>
