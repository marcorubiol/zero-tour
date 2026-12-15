import { describe, expect, it } from 'vitest';
import {
  cleanBackline,
  cleanInputList,
  effectiveRider,
  readBackline,
  readInputList,
  readOverrides,
  RIDER_LIST_MAX,
  validateBackline,
  validateInputList,
} from './rider-tech';

describe('validateBackline', () => {
  it('accepts pieces and fills what may be left out', () => {
    const res = validateBackline([{ category: ' Amps ', item: 'Fender Twin', provided_by: 'venue' }, { item: 'Kit 22"' }]);
    expect(res).toEqual({
      ok: true,
      value: [
        { category: 'Amps', item: 'Fender Twin', provided_by: 'venue', notes: '' },
        { category: '', item: 'Kit 22"', provided_by: 'band', notes: '' },
      ],
    });
  });
  it('refuses a piece without what it is, saying which row', () => {
    const res = validateBackline([{ item: 'ok' }, { item: '   ' }]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0]).toMatchObject({ index: 1, field: 'item' });
  });
  it('refuses an unknown provider', () => {
    expect(validateBackline([{ item: 'Bass amp', provided_by: 'promoter' }]).ok).toBe(false);
  });
  it('refuses something that is not a list, and more than the limit', () => {
    expect(validateBackline({ item: 'x' }).ok).toBe(false);
    expect(validateBackline(Array.from({ length: RIDER_LIST_MAX + 1 }, () => ({ item: 'x' }))).ok).toBe(false);
  });
});

describe('validateInputList', () => {
  it('accepts channels and sorts them', () => {
    const res = validateInputList([
      { channel: 2, source: 'Snare', mic: 'SM57' },
      { channel: 1, source: 'Kick', mic: 'Beta 91A', phantom: true },
    ]);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.map((c) => c.channel)).toEqual([1, 2]);
      expect(res.value[0]).toEqual({ channel: 1, source: 'Kick', mic: 'Beta 91A', insert: '', phantom: true, monitor: '', notes: '' });
    }
  });
  it('refuses a channel twice', () => {
    const res = validateInputList([
      { channel: 1, source: 'Kick' },
      { channel: 1, source: 'Snare' },
    ]);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues[0].message).toBe('duplicate_channel');
  });
  it('refuses a channel out of 1..128, not whole, or without a source', () => {
    expect(validateInputList([{ channel: 0, source: 'Kick' }]).ok).toBe(false);
    expect(validateInputList([{ channel: 129, source: 'Kick' }]).ok).toBe(false);
    expect(validateInputList([{ channel: 1.5, source: 'Kick' }]).ok).toBe(false);
    expect(validateInputList([{ channel: 3, source: '' }]).ok).toBe(false);
  });
  it('refuses phantom that is not yes or no', () => {
    expect(validateInputList([{ channel: 1, source: 'Kick', phantom: 'yes' }]).ok).toBe(false);
  });
});

describe('cleanBackline / cleanInputList (what the editor sends)', () => {
  it('drops the empty rows the form leaves', () => {
    expect(cleanBackline([{ item: '' }, { item: ' Rhodes ', provided_by: 'venue', category: 'Keys' }, {}])).toEqual([
      { category: 'Keys', item: 'Rhodes', provided_by: 'venue', notes: '' },
    ]);
  });
  it('numbers the channels that miss one, never twice', () => {
    const out = cleanInputList([
      { channel: 2, source: 'Snare' },
      { source: 'Kick' },
      { channel: 2, source: 'Hat' },
      { source: '   ' },
    ]);
    expect(out.map((c) => [c.channel, c.source])).toEqual([
      [1, 'Kick'],
      [2, 'Snare'],
      [3, 'Hat'],
    ]);
    expect(validateInputList(out).ok).toBe(true);
  });
});

describe('read* (stored lists, read defensively)', () => {
  it('skips what is not a valid row and never throws', () => {
    expect(readBackline(null)).toEqual([]);
    expect(readBackline([{ item: 'Kit' }, 42, { nope: true }])).toEqual([{ category: '', item: 'Kit', provided_by: 'band', notes: '' }]);
    expect(readInputList('x')).toEqual([]);
    expect(readInputList([{ channel: 2, source: 'B' }, { channel: 1, source: 'A' }]).map((c) => c.channel)).toEqual([1, 2]);
  });
  it('reads overrides: only the keys that are there', () => {
    expect(readOverrides(null)).toEqual({});
    expect(readOverrides([])).toEqual({});
    expect(readOverrides({ stage_plot_note: '  sin tarima  ', input_list: [] })).toEqual({ stage_plot_note: 'sin tarima', input_list: [] });
  });
});

describe('effectiveRider', () => {
  const master = { backline: [{ item: 'Kit' }], input_list: [{ channel: 1, source: 'Kick' }] };
  it('is the master where the gig did not vary it', () => {
    const r = effectiveRider(master, {});
    expect(r.backline.map((b) => b.item)).toEqual(['Kit']);
    expect(r.input_list.map((c) => c.source)).toEqual(['Kick']);
    expect([r.backlineVaried, r.inputVaried]).toEqual([false, false]);
  });
  it('is the gig\'s own list where it varied one, even an empty one', () => {
    const r = effectiveRider(master, { backline: [] });
    expect(r.backline).toEqual([]);
    expect(r.backlineVaried).toBe(true);
    expect(r.input_list.map((c) => c.source)).toEqual(['Kick']);
  });
  it('works without a master', () => {
    expect(effectiveRider(null, {})).toMatchObject({ backline: [], input_list: [] });
  });
});
