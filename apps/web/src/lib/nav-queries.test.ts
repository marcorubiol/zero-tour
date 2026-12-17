import { describe, expect, it, vi } from 'vitest';
import { fetchJSON } from './api';
import { projectDates, projectDatesQuery } from './nav-queries';

vi.mock('./api', () => ({ fetchJSON: vi.fn() }));

describe('dates visible in project cards and records', () => {
  it('keeps performances beyond the first 200, even on the same day', async () => {
    const day = '2030-04-04';
    const row = { performed_at: day, status: 'confirmed', project: { id: 'A' }, line_id: null, city: 'Girona' };
    const last = { ...row, id: '201', project: { id: 'B' } };
    const get = vi.mocked(fetchJSON)
      .mockResolvedValueOnce({ items: Array.from({ length: 200 }, (_, id) => ({ ...row, id: String(id) })), more: true })
      .mockResolvedValueOnce({ items: [last], more: false });
    const signal = new AbortController().signal;
    const { items } = await projectDatesQuery().queryFn({ signal });
    expect(get).toHaveBeenNthCalledWith(2, expect.stringContaining('offset=200'), signal);
    expect(items).toHaveLength(201);
    expect(projectDates(items.filter(p => p.project?.id === 'B'), day).next).toEqual(last);
  });
});
