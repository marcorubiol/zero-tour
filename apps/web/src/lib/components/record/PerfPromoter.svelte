<script lang="ts">
  /**
   * PerfPromoter — «Promotor / Contratante» on the road sheet (236, ADR-349
   * block 7), next to the venue: who contracts the gig when it is not the
   * venue. Its name and public contact are for the whole team, guests and
   * crew without `read:money` included (`get_performance_promoter`); no
   * figure, no deal, ever. Whoever edits the performance picks it from the
   * space's organizations; it lands on the gig's bolo, and Cuentas proposes
   * it as the invoice's payer.
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { addToast } from '$lib/components/Toast.svelte';
  import { promoterContact, promoterQueryKey, type PerformancePromoter } from '$lib/promoter';
  import { safeHref } from '$lib/utils/safe-url';
  import { tHere, type Locale } from '$lib/i18n';

  interface Props {
    performanceId: string;
    workspaceId: string;
    canEdit: boolean;
    locale: Locale;
  }

  let { performanceId, workspaceId, canEdit, locale }: Props = $props();
  const t = tHere();
  const queryClient = useQueryClient();

  const promoterQuery = createQuery(
    ownedStore(() => ({
      queryKey: promoterQueryKey(performanceId),
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ promoter: PerformancePromoter | null }>(
          `/api/performances/${encodeURIComponent(performanceId)}/promoter`,
          signal,
        ),
    })),
  );
  let promoter = $derived($promoterQuery.data?.promoter ?? null);

  let picking = $state(false);
  const orgsQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['organizations', 'options', workspaceId] as const,
      enabled: picking && Boolean(workspaceId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<{ items: Array<{ id: string; workspace_id: string; name: string }> }>(
          `/api/organizations?workspace_ids=${encodeURIComponent(workspaceId)}`,
          signal,
        ),
    })),
  );
  let orgs = $derived(($orgsQuery.data?.items ?? []).filter((o) => o.workspace_id === workspaceId));

  const save = createMutation({
    mutationFn: (organizationId: string | null) =>
      mutateJSON<{ promoter: PerformancePromoter | null }>(
        'PUT',
        `/api/performances/${encodeURIComponent(performanceId)}/promoter`,
        { organization_id: organizationId },
      ),
    onSuccess: (res) => {
      picking = false;
      queryClient.setQueryData(promoterQueryKey(performanceId), { promoter: res?.promoter ?? null });
      // Cuentas proposes it as the payer: its feed reads it.
      void queryClient.invalidateQueries({ queryKey: ['money-bolos'] });
    },
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function pick(ev: Event) {
    const value = (ev.currentTarget as HTMLSelectElement).value;
    if (value === '__none') return void $save.mutate(null);
    if (value) $save.mutate(value);
  }

  let contact = $derived(promoter ? promoterContact(promoter) : []);
  let site = $derived(promoter?.website ? (safeHref(promoter.website) ?? null) : null);
</script>

{#if promoter || canEdit}
  <div class="ficha-kv prom" data-testid="perf-promoter">
    <span class="ficha-kv__key">{t('promoter.label', locale)}</span>
    <span class="ficha-kv__val">
      {#if picking}
        <select
          class="prom__pick"
          aria-label={t('promoter.pick', locale)}
          disabled={$save.isPending || !$orgsQuery.isSuccess}
          onchange={pick}
          data-testid="perf-promoter-pick"
        >
          <option value="">{$orgsQuery.isSuccess ? t('promoter.pick', locale) : '…'}</option>
          {#if promoter}<option value="__none">{t('promoter.none_is_venue', locale)}</option>{/if}
          {#each orgs as o (o.id)}
            <option value={o.id} selected={o.id === promoter?.organization_id}>{o.name}</option>
          {/each}
        </select>
      {:else if promoter}
        <span class="prom__name">{promoter.name}</span>
        {#if contact.length > 0 || site}
          <span class="prom__contact">
            {#each contact as c, i (i)}
              {#if c === promoter.phone}<a href={`tel:${c.replace(/\s+/g, '')}`}>{c}</a>
              {:else if c === promoter.email}<a href={`mailto:${c}`}>{c}</a>
              {:else}<span>{c}</span>{/if}
            {/each}
            {#if site}<a href={site} target="_blank" rel="noopener">{t('promoter.web', locale)} ↗</a>{/if}
          </span>
        {/if}
      {:else}
        <span class="prom__muted">{t('promoter.same_as_venue', locale)}</span>
      {/if}
    </span>
    {#if canEdit && !picking}
      <span class="ficha-kv__act">
        <button type="button" class="btn--secondary btn--s" data-testid="perf-promoter-edit" onclick={() => (picking = true)}
          >{t(promoter ? 'promoter.change' : 'promoter.add', locale)}</button
        >
      </span>
    {:else if picking}
      <span class="ficha-kv__act">
        <button type="button" class="btn--quiet btn--s" onclick={() => (picking = false)}>{t('create.cancel', locale)}</button>
      </span>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    .prom__name {
      display: block;
      font-weight: 600;
    }
    .prom__contact {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2xs) var(--space-s);
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .prom__contact a {
      color: inherit;
    }
    .prom__muted {
      color: var(--text-muted);
    }
    .prom__pick {
      box-sizing: border-box;
      max-inline-size: 100%;
      min-block-size: var(--control-size-s);
      padding: var(--space-2xs) var(--space-xs);
      border: var(--line-hairline) solid var(--border-color-light);
      border-radius: var(--btn-border-radius);
      background: var(--bg);
      color: var(--text-color);
      font: inherit;
    }
  }
</style>
