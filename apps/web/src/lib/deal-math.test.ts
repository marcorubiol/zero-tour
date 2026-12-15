import { describe, expect, it } from 'vitest';
import {
  boloDealAmount,
  dealAmount,
  dealBase,
  dealPatchIssues,
  dealTypeOf,
  roundCents,
  settledTotal,
  type DealTerms,
} from './deal-math';

const fixed = (fee: number | null): DealTerms => ({ fee_amount: fee });
const door = (extra: Partial<DealTerms>): DealTerms => ({
  fee_amount: null,
  deal_type: 'box_office',
  box_office_basis: 'net',
  ...extra,
});

describe('roundCents', () => {
  it('rounds half away from zero, as Postgres round(numeric, 2)', () => {
    expect(roundCents(1.005)).toBe(1.01);
    expect(roundCents(2.675)).toBe(2.68);
    expect(roundCents(1.004)).toBe(1);
    expect(roundCents(-1.005)).toBe(-1.01);
    expect(roundCents(0)).toBe(0);
  });
});

describe('dealTypeOf', () => {
  it('reads an unknown or absent type as fixed (an older cached row)', () => {
    expect(dealTypeOf({})).toBe('fixed');
    expect(dealTypeOf({ deal_type: null })).toBe('fixed');
    expect(dealTypeOf({ deal_type: 'weird' })).toBe('fixed');
    expect(dealTypeOf({ deal_type: 'hybrid' })).toBe('hybrid');
  });
});

describe('dealBase', () => {
  it('is the gross on a gross basis, deductions ignored', () => {
    expect(dealBase(door({ box_office_basis: 'gross', box_office_gross: 5000, box_office_deductions: 800 }))).toBe(5000);
  });
  it('is the gross less deductions on a net basis, never below 0', () => {
    expect(dealBase(door({ box_office_gross: 5000, box_office_deductions: 800 }))).toBe(4200);
    expect(dealBase(door({ box_office_gross: 500, box_office_deductions: 800 }))).toBe(0);
    expect(dealBase(door({ box_office_gross: 500 }))).toBe(500);
  });
  it('is null while the door is not known', () => {
    expect(dealBase(door({}))).toBeNull();
  });
  it('takes numerics that travel as strings', () => {
    expect(dealBase(door({ box_office_gross: '1200.50', box_office_deductions: '200.50' }))).toBe(1000);
  });
});

describe('dealAmount · fixed', () => {
  it('is the fee, as it always was', () => {
    expect(dealAmount(fixed(3000))).toBe(3000);
    expect(dealAmount({ fee_amount: '1500.25' })).toBe(1500.25);
    expect(dealAmount(fixed(null))).toBeNull();
  });
  it('ignores the door fields of a fixed deal', () => {
    expect(dealAmount({ fee_amount: 3000, deal_type: 'fixed', box_office_gross: 99999, box_office_split_pct: 80 })).toBe(3000);
  });
});

describe('dealAmount · box office', () => {
  it('is split% of the net door', () => {
    expect(dealAmount(door({ box_office_gross: 10000, box_office_deductions: 2000, box_office_split_pct: 70 }))).toBe(5600);
  });
  it('is split% of the gross door', () => {
    expect(
      dealAmount(door({ box_office_basis: 'gross', box_office_gross: 10000, box_office_deductions: 2000, box_office_split_pct: 70 })),
    ).toBe(7000);
  });
  it('rounds to cents', () => {
    expect(dealAmount(door({ box_office_gross: 1234.57, box_office_split_pct: 33.33 }))).toBe(411.48);
  });
  it('is 0 with no tickets sold', () => {
    expect(dealAmount(door({ box_office_gross: 0, box_office_split_pct: 70 }))).toBe(0);
  });
  it('is 0 when costs eat the whole door', () => {
    expect(dealAmount(door({ box_office_gross: 1000, box_office_deductions: 1500, box_office_split_pct: 70 }))).toBe(0);
  });
  it('is null before the door is known, or without a split', () => {
    expect(dealAmount(door({ box_office_split_pct: 70 }))).toBeNull();
    expect(dealAmount(door({ box_office_gross: 1000 }))).toBeNull();
  });
  it('ignores the fee', () => {
    expect(dealAmount(door({ fee_amount: 9999, box_office_gross: 1000, box_office_split_pct: 50 }))).toBe(500);
  });
});

describe('dealAmount · hybrid', () => {
  const hybrid = (extra: Partial<DealTerms>): DealTerms => door({ deal_type: 'hybrid', ...extra });

  it('without a threshold, is the greater of the guarantee and the split', () => {
    expect(dealAmount(hybrid({ fee_amount: 2000, box_office_gross: 2000, box_office_split_pct: 80 }))).toBe(2000);
    expect(dealAmount(hybrid({ fee_amount: 2000, box_office_gross: 5000, box_office_split_pct: 80 }))).toBe(4000);
  });
  it('treats a threshold of 0 as no threshold', () => {
    expect(
      dealAmount(hybrid({ fee_amount: 2000, box_office_gross: 5000, box_office_split_pct: 80, box_office_threshold: 0 })),
    ).toBe(4000);
  });
  it('with a threshold, adds the split of what passes it to the guarantee', () => {
    expect(
      dealAmount(hybrid({ fee_amount: 1500, box_office_gross: 6000, box_office_deductions: 1000, box_office_split_pct: 60, box_office_threshold: 3000 })),
    ).toBe(1500 + 1200);
  });
  it('with a threshold not reached, is the guarantee', () => {
    expect(
      dealAmount(hybrid({ fee_amount: 1500, box_office_gross: 2000, box_office_split_pct: 60, box_office_threshold: 3000 })),
    ).toBe(1500);
  });
  it('with no tickets sold, is the guarantee', () => {
    expect(dealAmount(hybrid({ fee_amount: 1500, box_office_gross: 0, box_office_split_pct: 60 }))).toBe(1500);
  });
  it('before the door is known, is the guarantee; with none either, nothing', () => {
    expect(dealAmount(hybrid({ fee_amount: 1500, box_office_split_pct: 60 }))).toBe(1500);
    expect(dealAmount(hybrid({ fee_amount: null, box_office_split_pct: 60 }))).toBeNull();
  });
  it('without a guarantee, is the split alone (guarantee 0)', () => {
    expect(dealAmount(hybrid({ fee_amount: null, box_office_gross: 1000, box_office_split_pct: 50 }))).toBe(500);
    expect(
      dealAmount(hybrid({ fee_amount: null, box_office_gross: 1000, box_office_split_pct: 50, box_office_threshold: 400 })),
    ).toBe(300);
  });
});

describe('settledTotal (merch)', () => {
  it('adds merch to the billed amount, apart from it', () => {
    expect(dealAmount({ fee_amount: 3000, merch_amount: 420.5 })).toBe(3000);
    expect(settledTotal({ fee_amount: 3000, merch_amount: 420.5 })).toBe(3420.5);
  });
  it('is the merch alone while the door is not known', () => {
    expect(settledTotal(door({ box_office_split_pct: 70, merch_amount: 300 }))).toBe(300);
  });
  it('is null when nothing is known', () => {
    expect(settledTotal(fixed(null))).toBeNull();
  });
});

describe('boloDealAmount', () => {
  it('trusts the amount the base computed', () => {
    expect(boloDealAmount({ fee_amount: 100, deal_amount: '250.00' })).toBe(250);
    expect(boloDealAmount({ fee_amount: 100, deal_type: 'box_office', deal_amount: null })).toBeNull();
  });
  it('computes it for a cached row that came before the column', () => {
    expect(boloDealAmount({ fee_amount: 100 })).toBe(100);
  });
});

describe('dealPatchIssues', () => {
  it('lets a sound patch go', () => {
    expect(
      dealPatchIssues({ deal_type: 'hybrid', box_office_split_pct: 100, box_office_basis: 'gross', box_office_gross: 0, merch_amount: null }),
    ).toEqual([]);
  });
  it('refuses a split outside 0..100', () => {
    expect(dealPatchIssues({ box_office_split_pct: 101 })).toEqual([{ field: 'box_office_split_pct', issue: 'split_range' }]);
    expect(dealPatchIssues({ box_office_split_pct: -1 })).toEqual([{ field: 'box_office_split_pct', issue: 'split_range' }]);
  });
  it('refuses negative money', () => {
    expect(dealPatchIssues({ box_office_gross: -5, box_office_deductions: -1, box_office_threshold: -1, merch_amount: -0.01 })).toEqual([
      { field: 'box_office_threshold', issue: 'negative' },
      { field: 'box_office_gross', issue: 'negative' },
      { field: 'box_office_deductions', issue: 'negative' },
      { field: 'merch_amount', issue: 'negative' },
    ]);
  });
  it('refuses an unknown type or basis, and NaN', () => {
    expect(dealPatchIssues({ deal_type: 'percent' as never, box_office_basis: 'both' as never, box_office_gross: Number.NaN })).toEqual([
      { field: 'deal_type', issue: 'deal_type' },
      { field: 'box_office_basis', issue: 'basis' },
      { field: 'box_office_gross', issue: 'negative' },
    ]);
  });
});
