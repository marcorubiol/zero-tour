<script lang="ts">
  /** A chat opened from Today/the inbox has no mounted performance record.
      Fetch its roster only inside Info and use the exact same edit gate. */
  import { createQuery } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { performancePageQuery, performanceScheduleQuery } from '$lib/ahora-feeds.svelte';
  import { performanceRoster } from '$lib/planner';
  import { t, type Locale } from '$lib/i18n';
  import { rosterLabels, type TeamBundle } from './record/performance-team';
  import WhoGoes from './planner/WhoGoes.svelte';

  let { workspaceSlug, slug, performanceId, locale }: {
    workspaceSlug: string;
    slug: string;
    performanceId: string;
    locale: Locale;
  } = $props();

  const page = createQuery(ownedStore(() => ({
    ...performancePageQuery<TeamBundle>(workspaceSlug, slug),
    retry: false,
  })));
  const access = createQuery(ownedStore(() => ({
    ...performanceScheduleQuery<{ can_edit: boolean }>(performanceId),
    enabled: $page.data?.performance.id === performanceId,
    retry: false,
  })));
  const bundle = $derived($page.data?.performance.id === performanceId ? $page.data : null);
</script>

{#if bundle}
  {@const perf = bundle.performance}
  {@const labels = rosterLabels(bundle)}
  {@const roster = performanceRoster(bundle)}
  {#if roster.length || perf.commitments?.length || $access.data?.can_edit}
    <h4>{t('ficha.who_here', locale)}</h4>
    <WhoGoes
      compact
      target="performance"
      id={performanceId}
      workspaceId={perf.workspace_id}
      projectId={perf.project?.id}
      commitments={perf.commitments}
      {roster}
      roles={labels.roles}
      fallbackNames={labels.names}
      editable={$access.data?.can_edit === true}
      addLabel={'+ ' + t('ficha.add_team', locale)}
      pickerPlaceholder={t('ficha.find_team', locale)}
      {locale}
    />
  {/if}
{:else if $page.isError}
  <button type="button" class="btn--quiet btn--s" onclick={() => void $page.refetch()}>{t('ui.retry', locale)}</button>
{/if}

<style>
  @layer components {
    h4 {
      margin: 0;
      font-size: var(--text-s);
      color: var(--heading-color);
    }
  }
</style>
