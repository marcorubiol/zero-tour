import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$lib/session.svelte', () => ({
  clearSession: vi.fn(),
  sessionReady: vi.fn(async () => {}),
  recoverSession: vi.fn(async () => false),
}));

const { ApiError } = await import('$lib/api');
const { loadFailKind, retryLoad, spaceFail } = await import('./load-fail');

describe('loadFailKind', () => {
  it.each([404, 403])('%i is missing: not there for you', (status) => {
    expect(loadFailKind(new ApiError(status, 'x'))).toBe('missing');
  });
  it.each([500, 502, 503, 400, 409])('%i is a failure, never «does not exist»', (status) => {
    expect(loadFailKind(new ApiError(status, 'boom'))).toBe('failed');
  });
  it('the network (fetch’s TypeError) and anything unknown fail', () => {
    expect(loadFailKind(new TypeError('Failed to fetch'))).toBe('failed');
    expect(loadFailKind(new Error('Not found'))).toBe('failed');
    expect(loadFailKind('boom')).toBe('failed');
  });
});

describe('retryLoad', () => {
  it('never asks again for a missing record', () => {
    expect(retryLoad(0, new ApiError(404, 'Not found'))).toBe(false);
    expect(retryLoad(0, new ApiError(403, 'Forbidden'))).toBe(false);
  });
  it('asks a failure once, then hands over to «Try again»', () => {
    expect(retryLoad(0, new ApiError(500, 'boom'))).toBe(true);
    expect(retryLoad(1, new ApiError(500, 'boom'))).toBe(false);
  });
});

describe('fetchJSON', () => {
  it('throws an ApiError carrying the status, with the message it always had', async () => {
    const { fetchJSON } = await import('$lib/api');
    const reply = (status: number, body: unknown) =>
      vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', reply(404, {}));
    await expect(fetchJSON('/x')).rejects.toMatchObject({ status: 404, message: 'Not found' });
    vi.stubGlobal('fetch', reply(500, { detail: 'boom' }));
    await expect(fetchJSON('/x')).rejects.toMatchObject({ status: 500, message: 'boom' });
    vi.unstubAllGlobals();
  });
});

describe('spaceFail', () => {
  const list = { isSuccess: true, isFetching: false, isError: false, error: null };
  it('says nothing when the space is one of yours', () => {
    expect(spaceFail(list, 'ws-1')).toBeNull();
  });
  it('a space that is not yours is missing, not «Loading…» for ever', () => {
    expect(loadFailKind(spaceFail(list, ''))).toBe('missing');
  });
  it('waits while the list is on its way, also over a cached one', () => {
    expect(spaceFail({ ...list, isSuccess: false, isFetching: true }, '')).toBeNull();
    expect(spaceFail({ ...list, isFetching: true }, '')).toBeNull();
  });
  it('the list failing is a failure, with its retry', () => {
    const boom = new ApiError(503, 'boom');
    expect(spaceFail({ isSuccess: false, isFetching: false, isError: true, error: boom }, '')).toBe(boom);
    expect(loadFailKind(spaceFail({ isSuccess: false, isFetching: false, isError: true, error: boom }, ''))).toBe('failed');
  });
});
