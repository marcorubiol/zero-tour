<script lang="ts" module>
  import type { DealBasis, DealType } from '$lib/deal-math';

  /** The deal as the fee dialog types it: every number still a string. */
  export interface DealDraft {
    type: DealType;
    pct: string;
    basis: DealBasis;
    threshold: string;
    gross: string;
    deductions: string;
    merch: string;
  }

  export function dealDraftOf(b: {
    deal_type?: string | null;
    box_office_split_pct?: number | string | null;
    box_office_basis?: string | null;
    box_office_threshold?: number | string | null;
    box_office_gross?: number | string | null;
    box_office_deductions?: number | string | null;
    merch_amount?: number | string | null;
  }, show: (n: number) => string): DealDraft {
    const s = (v: number | string | null | undefined) => (v === null || v === undefined || v === '' ? '' : show(Number(v)));
    return {
      type: b.deal_type === 'box_office' || b.deal_type === 'hybrid' ? b.deal_type : 'fixed',
      pct: s(b.box_office_split_pct),
      basis: b.box_office_basis === 'gross' ? 'gross' : 'net',
      threshold: s(b.box_office_threshold),
      gross: s(b.box_office_gross),
      deductions: s(b.box_office_deductions),
      merch: s(b.merch_amount),
    };
  }
</script>

<script lang="ts">
  /**
   * DealTerms — the deal of a bolo in the fee dialog (236, ADR-349 block 7):
   * «Caché fijo · Taquilla · Mixto», the fields each one needs, and the amount
   * it bills, live, as the base will compute it (`$lib/deal-math`, the mirror
   * of `private.bolo_deal_amount`). Merch is apart: it adds to what the night
   * left, never to the invoice.
   *
   * The fee field stays the parent's (it is the fixed fee, or the hybrid's
   * guarantee): this piece only draws the rest and the preview.
   */
  import Segmented from '$lib/components/Segmented.svelte';
  import Input from '$lib/components/Input.svelte';
  import { dealAmount, dealBase, settledTotal, type DealTerms } from '$lib/deal-math';
  import { parseAmountInput } from '$lib/expense';
  import { fmtFee } from '$lib/money';
  import { tHere, type Locale } from '$lib/i18n';

  interface Props {
    draft: DealDraft;
    /** The fee field's text: the fixed fee, or the hybrid's guarantee. */
    fee: string;
    currency: string;
    errorOf: (id: string) => string | undefined;
    locale: Locale;
  }

  let { draft = $bindable(), fee, currency, errorOf, locale }: Props = $props();
  const t = tHere();

  const amountOf = (raw: string) => (raw.trim() ? parseAmountInput(raw) : null);

  let terms = $derived<DealTerms>({
    fee_amount: amountOf(fee),
    deal_type: draft.type,
    box_office_split_pct: amountOf(draft.pct),
    box_office_basis: draft.basis,
    box_office_threshold: amountOf(draft.threshold),
    box_office_gross: amountOf(draft.gross),
    box_office_deductions: amountOf(draft.deductions),
    merch_amount: amountOf(draft.merch),
  });
  let amount = $derived(dealAmount(terms));
  let base = $derived(dealBase(terms));
  let total = $derived(settledTotal(terms));
  let merch = $derived(amountOf(draft.merch));
</script>

<div class="deal" data-testid="deal-terms">
  <Segmented
    label={t('deal.type', locale)}
    bind:value={draft.type}
    options={[
      { value: 'fixed', label: t('deal.type_fixed', locale) },
      { value: 'box_office', label: t('deal.type_box_office', locale) },
      { value: 'hybrid', label: t('deal.type_hybrid', locale) },
    ]}
    optionTestid={(v) => `deal-type-${v}`}
  />

  {#if draft.type !== 'fixed'}
    <div class="deal__row">
      <Input
        id="deal-pct"
        label={t('deal.split_pct', locale)}
        type="text"
        inputmode="decimal"
        bind:value={draft.pct}
        placeholder="70"
        error={errorOf('deal-pct')}
      />
      <Segmented
        label={t('deal.basis', locale)}
        bind:value={draft.basis}
        options={[
          { value: 'net', label: t('deal.basis_net', locale) },
          { value: 'gross', label: t('deal.basis_gross', locale) },
        ]}
      />
    </div>
    {#if draft.type === 'hybrid'}
      <Input
        id="deal-threshold"
        label={t('deal.threshold', locale)}
        type="text"
        inputmode="decimal"
        bind:value={draft.threshold}
        helper={t('deal.threshold_help', locale)}
        error={errorOf('deal-threshold')}
      />
    {/if}
    <div class="deal__row">
      <Input
        id="deal-gross"
        label={t('deal.gross', locale)}
        type="text"
        inputmode="decimal"
        bind:value={draft.gross}
        placeholder={t('deal.gross_ph', locale)}
        error={errorOf('deal-gross')}
      />
      {#if draft.basis === 'net'}
        <Input
          id="deal-deductions"
          label={t('deal.deductions', locale)}
          type="text"
          inputmode="decimal"
          bind:value={draft.deductions}
          error={errorOf('deal-deductions')}
        />
      {/if}
    </div>
  {/if}

  <Input
    id="deal-merch"
    label={t('deal.merch', locale)}
    type="text"
    inputmode="decimal"
    bind:value={draft.merch}
    helper={t('deal.merch_help', locale)}
    error={errorOf('deal-merch')}
  />

  <dl class="deal__sum" aria-live="polite" data-testid="deal-preview">
    {#if draft.type !== 'fixed' && base !== null}
      <div class="deal__line">
        <dt>{t(draft.basis === 'gross' ? 'deal.base_gross' : 'deal.base_net', locale)}</dt>
        <dd>{fmtFee(base, currency, locale)}</dd>
      </div>
    {/if}
    <div class="deal__line deal__line--main">
      <dt>{t('deal.to_invoice', locale)}</dt>
      <dd data-testid="deal-amount">{amount === null ? t('deal.no_amount_yet', locale) : fmtFee(amount, currency, locale)}</dd>
    </div>
    {#if merch !== null}
      <div class="deal__line">
        <dt>{t('deal.settled_total', locale)}</dt>
        <dd>{fmtFee(total, currency, locale)}</dd>
      </div>
    {/if}
  </dl>
</div>

<style>
  @layer components {
    .deal {
      display: flex;
      flex-direction: column;
      gap: var(--field-gap);
    }
    .deal__row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
      gap: var(--space-s);
      align-items: start;
    }
    .deal__sum {
      display: grid;
      gap: var(--space-2xs);
      margin: 0;
      padding-block-start: var(--space-xs);
      border-block-start: var(--line-hairline) solid var(--border-color-light);
    }
    .deal__line {
      display: flex;
      justify-content: space-between;
      gap: var(--space-s);
      color: var(--text-muted);
    }
    .deal__line dt,
    .deal__line dd {
      margin: 0;
    }
    .deal__line dd {
      font-variant-numeric: tabular-nums;
    }
    .deal__line--main {
      color: var(--text-color);
      font-weight: 600;
    }
  }
</style>
