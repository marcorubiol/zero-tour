/**
 * What a deal bills (236, ADR-349 block 7): the fixed fee, a share of the
 * door, or a guarantee with a share of the door on top.
 *
 * ONE RULE, TWO PLACES. The base has the same rule in
 * `private.bolo_deal_amount` (`20261215180000_music_depth.sql`): the invoice
 * the RPC creates bills that amount, and `list_money_bolos` returns it as
 * `deal_amount`. This module is its exact mirror for the live preview while
 * typing, and for a cached row that came before the column did. Change one,
 * change the other (and the tests below both).
 *
 *   fixed      → the fee (`fee_amount`), as it always was.
 *   box_office → base × split% (base: the gross, or the gross less the
 *                deductible costs, never below 0). No door yet: no amount.
 *   hybrid     → guarantee = the fee (0 when none). With a threshold above 0:
 *                guarantee + (base − threshold, never below 0) × split%.
 *                Without one: the greater of the guarantee and base × split%.
 *                No door yet: the guarantee (null when there is none).
 *
 * Rounded to cents, half away from zero, as Postgres `round(numeric, 2)`.
 * Merch is never part of the billed amount: it is shown apart and added to
 * what the deal settled (`settledTotal`).
 */

export const DEAL_TYPES = ['fixed', 'box_office', 'hybrid'] as const;
export type DealType = (typeof DEAL_TYPES)[number];

export const DEAL_BASES = ['gross', 'net'] as const;
export type DealBasis = (typeof DEAL_BASES)[number];

/** The deal terms of a bolo, as `list_money_bolos` returns them (absent on an older cached row). */
export interface DealTerms {
  fee_amount: number | string | null;
  deal_type?: string | null;
  box_office_split_pct?: number | string | null;
  box_office_basis?: string | null;
  box_office_threshold?: number | string | null;
  box_office_gross?: number | string | null;
  box_office_deductions?: number | string | null;
  merch_amount?: number | string | null;
}

/** Postgres numerics may travel as strings; anything else not a finite number is «not said». */
function num(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Cents, half away from zero, without the float error of `1.005 * 100`. */
export function roundCents(n: number): number {
  const sign = n < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(n) * 100 + 1e-7)) / 100;
}

export function dealTypeOf(terms: Pick<DealTerms, 'deal_type'>): DealType {
  const t = terms.deal_type;
  return t === 'box_office' || t === 'hybrid' ? t : 'fixed';
}

/** The door the share is taken from: the gross, or the gross less costs (never below 0). Null without a gross. */
export function dealBase(terms: DealTerms): number | null {
  const gross = num(terms.box_office_gross);
  if (gross === null) return null;
  if (terms.box_office_basis === 'gross') return gross;
  return Math.max(0, gross - (num(terms.box_office_deductions) ?? 0));
}

/** What the deal bills (see the head of this module). Null: nothing to bill yet. */
export function dealAmount(terms: DealTerms): number | null {
  const fee = num(terms.fee_amount);
  const type = dealTypeOf(terms);
  if (type === 'fixed') return fee;
  const base = dealBase(terms);
  const pct = num(terms.box_office_split_pct);
  if (type === 'box_office') {
    return base === null || pct === null ? null : roundCents((base * pct) / 100);
  }
  // hybrid
  if (base === null || pct === null) return fee === null ? null : roundCents(fee);
  const guarantee = fee ?? 0;
  const threshold = num(terms.box_office_threshold) ?? 0;
  if (threshold > 0) return roundCents(guarantee + (Math.max(0, base - threshold) * pct) / 100);
  return roundCents(Math.max(guarantee, (base * pct) / 100));
}

/** The billed amount plus merch: what the night left. Null when neither is known. */
export function settledTotal(terms: DealTerms): number | null {
  const amount = dealAmount(terms);
  const merch = num(terms.merch_amount);
  if (amount === null && merch === null) return null;
  return roundCents((amount ?? 0) + (merch ?? 0));
}

/** The amount a bolo counts for in Cuentas: the deal's when the base sent it, else the rule here. */
export function boloDealAmount(b: DealTerms & { deal_amount?: number | string | null }): number | null {
  if (b.deal_amount !== undefined) return num(b.deal_amount);
  return dealAmount(b);
}

/** The fields `update_bolo_deal` takes; a key present is written, null clears it. */
export interface DealPatch {
  deal_type?: DealType;
  box_office_split_pct?: number | null;
  box_office_basis?: DealBasis;
  box_office_threshold?: number | null;
  box_office_gross?: number | null;
  box_office_deductions?: number | null;
  merch_amount?: number | null;
}

export type DealIssue = 'split_range' | 'negative' | 'deal_type' | 'basis';

/**
 * The patch as the base will check it: a split between 0 and 100, no
 * negative money, a known type and basis. Empty when it can go.
 */
export function dealPatchIssues(patch: DealPatch): Array<{ field: keyof DealPatch; issue: DealIssue }> {
  const out: Array<{ field: keyof DealPatch; issue: DealIssue }> = [];
  if (patch.deal_type !== undefined && !(DEAL_TYPES as readonly string[]).includes(patch.deal_type)) {
    out.push({ field: 'deal_type', issue: 'deal_type' });
  }
  if (patch.box_office_basis !== undefined && !(DEAL_BASES as readonly string[]).includes(patch.box_office_basis)) {
    out.push({ field: 'box_office_basis', issue: 'basis' });
  }
  const pct = patch.box_office_split_pct;
  if (pct !== undefined && pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) {
    out.push({ field: 'box_office_split_pct', issue: 'split_range' });
  }
  for (const field of ['box_office_threshold', 'box_office_gross', 'box_office_deductions', 'merch_amount'] as const) {
    const v = patch[field];
    if (v !== undefined && v !== null && (!Number.isFinite(v) || v < 0)) out.push({ field, issue: 'negative' });
  }
  return out;
}
