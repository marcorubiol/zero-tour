<script lang="ts">
  /**
   * PerfRiderTech — the music rider on a gig's «Materiales» (236, ADR-349
   * block 7): the master's Backline · Input list · Stage plot as this gig
   * uses them, and «Variar para este bolo» to change a list or say what
   * changes in the stage plot here, without touching the master
   * (`performance.rider_overrides`). «Volver al maestro» drops the variation.
   *
   * Reads the same `performance-rider` feed as «Papeles» (one request).
   */
  import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
  import { ownedStore } from '$lib/owned-store.svelte';
  import { fetchJSON, mutateJSON } from '$lib/api';
  import { addToast } from '$lib/components/Toast.svelte';
  import Button from '$lib/components/Button.svelte';
  import RiderTechView from '$lib/components/rider/RiderTechView.svelte';
  import RiderTechEditor, { backlineDraft, inputDraft, type BacklineDraft, type InputDraft } from '$lib/components/rider/RiderTechEditor.svelte';
  import { cleanBackline, cleanInputList, effectiveRider, type RiderOverrides } from '$lib/rider-tech';
  import type { RiderVersion } from '$lib/rider-version';
  import { tHere, type Locale } from '$lib/i18n';

  interface Props {
    performanceId: string;
    canEdit: boolean;
    locale: Locale;
  }

  let { performanceId, canEdit, locale }: Props = $props();
  const t = tHere();
  const queryClient = useQueryClient();

  interface RiderFeed {
    latest: RiderVersion | null;
    overrides?: RiderOverrides;
  }
  const riderQuery = createQuery(
    ownedStore(() => ({
      queryKey: ['performance-rider', performanceId] as const,
      retry: false,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchJSON<RiderFeed>(`/api/performances/${encodeURIComponent(performanceId)}/rider`, signal),
    })),
  );

  let master = $derived($riderQuery.data?.latest ?? null);
  let overrides = $derived<RiderOverrides>($riderQuery.data?.overrides ?? {});
  let rider = $derived(effectiveRider(master, overrides));
  let varied = $derived(Object.keys(overrides).length > 0);
  let hasContent = $derived(
    rider.backline.length > 0 ||
      rider.input_list.length > 0 ||
      Boolean(master?.stage_plot_path || overrides.stage_plot_note),
  );

  let editing = $state(false);
  let visible = $derived(canEdit || editing || $riderQuery.isPending || $riderQuery.isError || hasContent);
  let eBackline = $state<BacklineDraft[]>([]);
  let eInputs = $state<InputDraft[]>([]);
  let eNote = $state('');

  function openEdit() {
    eBackline = backlineDraft(rider.backline);
    eInputs = inputDraft(rider.input_list);
    eNote = overrides.stage_plot_note ?? '';
    editing = true;
  }

  const save = createMutation({
    mutationFn: (next: RiderOverrides | null) =>
      mutateJSON<{ overrides: RiderOverrides }>('PUT', `/api/performances/${encodeURIComponent(performanceId)}/rider`, {
        overrides: next,
      }),
    onSuccess: () => {
      editing = false;
      void queryClient.invalidateQueries({ queryKey: ['performance-rider', performanceId] });
      addToast({ tone: 'success', message: t('rider_tech.saved', locale) });
    },
    onError: (err) => addToast({ tone: 'danger', message: err instanceof Error ? err.message : t('perf.unexpected', locale) }),
  });

  function submit(e: Event) {
    e.preventDefault();
    if ($save.isPending) return;
    const backline = cleanBackline(eBackline);
    const inputs = cleanInputList(eInputs.map((r) => ({ ...r, channel: r.channel ?? undefined })));
    const masterBackline = JSON.stringify(effectiveRider(master, {}).backline);
    const masterInputs = JSON.stringify(effectiveRider(master, {}).input_list);
    // Only what differs from the master is a variation.
    const next: RiderOverrides = {};
    if (JSON.stringify(backline) !== masterBackline) next.backline = backline;
    if (JSON.stringify(inputs) !== masterInputs) next.input_list = inputs;
    if (eNote.trim()) next.stage_plot_note = eNote.trim();
    $save.mutate(Object.keys(next).length > 0 ? next : null);
  }
</script>

{#if canEdit && !editing && !hasContent && !varied && $riderQuery.isSuccess}
  <p class="ficha-kv">
    <span class="ficha-kv__key">{t('rider_tech.title', locale)}</span>
    <span class="ficha-kv__val"></span>
    <span class="ficha-kv__act">
      <button type="button" class="btn--secondary btn--s" data-testid="perf-rider-vary" onclick={openEdit}>
        + {t('ficha.add_tech', locale)}
      </button>
    </span>
  </p>
{:else if visible}
<section class="prt" aria-label={t('rider_tech.title', locale)} data-testid="perf-rider-tech">
  <div class="prt__bar">
    <h3 class="block-title block-title--s">{t('rider_tech.title', locale)}</h3>
    {#if canEdit && !editing && $riderQuery.isSuccess}
      <div class="prt__acts">
        <button type="button" class="btn--secondary btn--s" data-testid="perf-rider-vary" onclick={openEdit}>{t('rider_tech.vary', locale)}</button>
        {#if varied}
          <button type="button" class="btn--quiet btn--s" disabled={$save.isPending} onclick={() => $save.mutate(null)}>{t('rider_tech.back_to_master', locale)}</button>
        {/if}
      </div>
    {/if}
  </div>
  {#if $riderQuery.isPending}
    <p class="prt__muted">…</p>
  {:else if $riderQuery.isError}
    <p class="prt__muted">{t('perf.unexpected', locale)}</p>
  {:else if editing}
    <form class="prt__form" onsubmit={submit} data-testid="perf-rider-form">
      <p class="prt__muted">{t('rider_tech.vary_hint', locale)}</p>
      <RiderTechEditor bind:backline={eBackline} bind:inputs={eInputs} open idPrefix="perf-rider" {locale} />
      <label class="prt__field">
        <span class="prt__label">{t('rider_tech.plot_note', locale)}</span>
        <input class="prt__in" bind:value={eNote} maxlength="1000" placeholder={t('rider_tech.plot_note_ph', locale)} />
      </label>
      <div class="prt__acts">
        <Button type="submit" size="xs" loading={$save.isPending}>{t('ui.save', locale)}</Button>
        <Button variant="quiet" size="xs" onclick={() => (editing = false)}>{t('create.cancel', locale)}</Button>
      </div>
    </form>
  {:else}
    <RiderTechView
      backline={rider.backline}
      inputList={rider.input_list}
      stagePlotPath={master?.stage_plot_path ?? null}
      stagePlotName={master?.stage_plot_name ?? null}
      stagePlotNote={overrides.stage_plot_note ?? null}
      backlineVaried={rider.backlineVaried}
      inputVaried={rider.inputVaried}
      {locale}
    />
  {/if}
</section>
{/if}

<style>
  @layer components {
    .prt,
    .prt__form {
      display: grid;
      gap: var(--space-s);
    }
    .prt__bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-xs);
    }
    .prt__acts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-xs);
    }
    .prt__muted {
      margin: 0;
      color: var(--text-muted);
    }
    .prt__field {
      display: grid;
      gap: var(--space-2xs);
    }
    .prt__label {
      color: var(--text-muted);
      font-size: var(--text-s);
    }
    .prt__in {
      box-sizing: border-box;
      inline-size: 100%;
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
