<script lang="ts">
  /** Step through the period shown beside these arrows. */
  import { t, type Locale } from '$lib/i18n';
  import type { PlannerView } from '$lib/planner';

  interface Props {
    view: PlannerView;
    locale: Locale;
    /** `shift` = una muesca literal, no un salto a plan: el mismo gesto que
        `Shift+← →` en el Planner, con el ratón. La pantalla no lo anuncia
        (ADR-154): es un atajo para quien lo sabe. */
    onStepBack: (shift?: boolean) => void;
    onStepNext: (shift?: boolean) => void;
  }
  let { view, locale, onStepBack, onStepNext }: Props = $props();

  /* THE ARROWS SAY WHAT THEY DO IN THIS DRAWING (uso #15): in the Day they
     travel to the next day that HOLDS something, not to tomorrow. «Next
     month» was the name on all of them. */
  let stepKeys = $derived(
    view === 'day'
      ? { prev: 'planner.prev_planned', next: 'planner.next_planned' }
      : view === 'season'
        ? { prev: 'planner.prev_season', next: 'planner.next_season' }
        : { prev: 'availability_share.prev_month', next: 'availability_share.next_month' },
  );
</script>

<!-- Small on purpose, 28px squares: the thing they must not do is compete
     with the title: the title says where you are, these only move it. -->
<button
  type="button"
  class="cal__arw hit"
  aria-label={t(stepKeys.prev, locale)}
  title={t(stepKeys.prev, locale)}
  onclick={(e) => onStepBack(e.shiftKey)}>‹</button
>
<button
  type="button"
  class="cal__arw hit"
  aria-label={t(stepKeys.next, locale)}
  title={t(stepKeys.next, locale)}
  onclick={(e) => onStepNext(e.shiftKey)}>›</button
>

<style>
  @layer components {
    .cal__arw {
      inline-size: var(--control-size-s);
      block-size: var(--control-size-s);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--radius-m);
      background: var(--bg-ultra-light);
      color: var(--text-color);
      font-size: var(--text-l);
      font-style: normal;
      line-height: 1;
      cursor: pointer;
      transition: background var(--transition), border-color var(--transition), color var(--transition);
    }
    @media (hover: hover) {
      .cal__arw:hover {
        color: var(--heading-color);
        background: var(--bg-hover);
        border-color: var(--border-color-dark);
      }
    }
    @media (pointer: coarse) {
      .cal__arw {
        inline-size: var(--touch-target);
        block-size: var(--touch-target);
      }
    }
  }
</style>
