<script lang="ts">
  import { page } from '$app/state';
  import { createQuery } from '@tanstack/svelte-query';
  import { tick } from 'svelte';
  import { fetchJSON } from '$lib/api';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { appLocale, t } from '$lib/i18n';
  import { isWall, wallRefetch } from '$lib/roadsheet-wall';
  import type { AhoraRoadsheet } from '$lib/ahora-feeds.svelte';
  import PerformanceRecord from '$lib/components/record/PerformanceRecord.svelte';
  import PassSheet from '$lib/components/record/PassSheet.svelte';
  import RecordState from '$lib/components/RecordState.svelte';
  import RoadsheetWall from '$lib/components/RoadsheetWall.svelte';

  const locale = appLocale();
  let workspaceSlug = $derived(page.params.workspace ?? '');
  let slug = $derived(page.params.slug ?? '');
  let wall = $derived(isWall(page.url.searchParams));
  let print = $derived(!wall && page.url.searchParams.get('print') === '1');

  // Only print and the dressing-room display need the read-only projection.
  // Same request and role filtering as RoadsheetPreview, without creating a public link.
  const projection = createQuery(ownedStore(() => {
    const k = { ws: workspaceSlug, slug, role: 'full' };
    return {
      enabled: wall || print,
      queryKey: ['roadsheet', k] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<AhoraRoadsheet>(
          `/api/performances/${encodeURIComponent(k.slug)}/roadsheet?ws=${encodeURIComponent(k.ws)}&role=${k.role}`,
          signal,
        ),
      refetchInterval: wall ? wallRefetch(true) : false,
    };
  }));

  let readyToPrint = $derived(print && Boolean($projection.data));
  $effect(() => {
    if (!readyToPrint) return;
    void tick().then(async () => {
      // Render PassSheet's folds before Chromium suspends script callbacks for print.
      window.dispatchEvent(new Event('beforeprint'));
      await document.fonts.ready;
      if (readyToPrint) window.print();
    });
  });
</script>

{#if !wall && !print}
  <PerformanceRecord {workspaceSlug} {slug} />
{:else if !$projection.data}
  <RecordState
    loading={$projection.isPending}
    error={$projection.error}
    missingText={t('roadsheet.not_found', locale)}
    failedText={t('roadsheet.load_error', locale)}
    onretry={() => void $projection.refetch()}
    {locale}
  />
{:else}
  {@const { roadsheet: sheet, venue_timezone: venueTz } = $projection.data}
  <div class="sheet-output" class:sheet-output--wall={wall}>
    {#if wall}
      <RoadsheetWall {sheet} {venueTz} {locale} updatedAt={$projection.dataUpdatedAt} backHref={page.url.pathname} />
    {:else}
      <PassSheet {sheet} {venueTz} {locale} />
    {/if}
  </div>
{/if}

<style>
  @layer components-overrides {
    /* Match the unlayered shell layout. The wall also leaves the navigation
       out of the tab order instead of covering it with a fixed panel. */
    :global(.shell:has(.sheet-output--wall) > :not(main)),
    :global(.shell__content:has(.sheet-output--wall) > :not(.sheet-output)) {
      display: none;
    }
    :global(.shell:has(.sheet-output--wall)),
    :global(.shell__content:has(.sheet-output--wall)) {
      display: block;
      padding: 0;
      max-inline-size: none;
    }
    @media print {
      :global(.shell:has(.sheet-output) > :not(main)),
      :global(.shell__content:has(.sheet-output) > :not(.sheet-output)) {
        display: none;
      }
      :global(.shell:has(.sheet-output)),
      :global(.shell__content:has(.sheet-output)) {
        display: block;
        padding: 0;
        min-block-size: 0;
      }
    }
  }
</style>
