<script lang="ts">
  import Dialog from '$lib/components/Dialog.svelte';
  import { appLocale, appLocaleTag, t } from '$lib/i18n';
  import { formatDay } from '$lib/datetime';
  import { tourPreferences } from '$lib/tour-preferences.svelte';
  import type { PlanTour } from '$lib/tour-strip';

  let { tour, close, openDay }: { tour: PlanTour; close: () => void; openDay?: (day: string) => void } = $props();
  const locale = appLocale();
  const dayLabel = (iso: string) => formatDay(iso, { locale: appLocaleTag() });
  const stops = $derived.by(() => {
    const dates = new Map<string, Set<string>>();
    for (const mark of tour.marks) {
      const names = dates.get(mark.day) ?? new Set<string>();
      if (mark.label) names.add(mark.label);
      dates.set(mark.day, names);
    }
    return [...dates].sort(([a], [b]) => a.localeCompare(b));
  });
  function split(day?: string) {
    tourPreferences.separate(tour, day);
    close();
  }
</script>

<Dialog open title={t(tour.status === 'suggested' ? 'planner.tour_suggestion' : 'planner.agenda_tour', locale)} onclose={close} size="s">
  {#if tour.name}<strong>{tour.name}</strong>{/if}
  <ol class="review">
    {#each stops as [day, names] (day)}
      {@const text = [dayLabel(day), ...names].join(' · ')}
      <li>
        {#if openDay}
          <button type="button" class="review__day" onclick={() => { close(); openDay?.(day); }}>{text} →</button>
        {:else}
          <span>{text}</span>
        {/if}
        {#if day < tour.last && stops.length > 2}
          <button type="button" class="review__break" onclick={() => split(day)}>
            {t('planner.tour_break', locale, { day: dayLabel(day) })}
          </button>
        {/if}
      </li>
    {/each}
  </ol>
  <p class="review__note">{t('planner.tour_local', locale)}</p>
  {#snippet actions()}
    <button class="btn--secondary" type="button" onclick={() => split()}>{t('planner.tour_separate', locale)}</button>
    {#if tour.status === 'suggested'}
      <button class="btn--primary" type="button" onclick={() => { tourPreferences.confirm(tour); close(); }}>{t('planner.tour_confirm', locale)}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
 @layer components {
  .review { margin-block: var(--space-s); padding: 0; list-style: none; }
  .review li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-xs); border-block-start: var(--divider-light); }
  .review button { min-block-size: var(--touch-target); background: transparent; padding: 0; border: 0; text-align: start; color: inherit; }
  @media (hover: hover) { .review button:hover { background: var(--bg-hover); } }
  .review .review__break, .review__note { font-size: var(--text-s); color: var(--text-muted); }
  .review__day { font-weight: 550; }
 }
</style>
