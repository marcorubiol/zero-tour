import { afterEach, expect, it, vi } from 'vitest';
import { GET, type TeamItem } from './+server';

afterEach(() => vi.restoreAllMocks());

it('team search keeps roles within one workspace and excludes those of hidden performances', async () => {
  const a = '0b0b0b0b-0000-4000-8000-000000000001';
  const b = '0b0b0b0b-0000-4000-8000-000000000002';
  const person = { id: 'p', slug: 'alex', full_name: 'Alex' };
  const url = new URL('https://zerotour.test/api/team?workspace_ids=' + a + ',' + b);
  const authorization = 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIiwiZXhwIjo5OTk5OTk5OTk5fQ.sig';
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, config) => {
    expect(new Headers(config?.headers).get('authorization')).toBe(authorization);
    const query = new URL(String(input));
    if (query.pathname.endsWith('/commitment_person')) return Response.json([]);
    expect(query.searchParams.get('select')).toContain('role');
    if (query.pathname.endsWith('/cast_member')) return Response.json([
      { person, workspace_id: a, role: 'Actor', project_id: 'p1' },
      { person, workspace_id: b, role: 'Director', project_id: 'p2' },
    ]);
    if (query.pathname.endsWith('/crew_assignment')) return Response.json([
      { person, workspace_id: a, role: 'Actor', performance: { project_id: 'p1' } },
      { person, workspace_id: a, role: 'Sound', performance: { project_id: 'p1' } },
      { person, workspace_id: b, role: 'Lighting', performance: null },
    ]);
    throw new Error('Unexpected team source');
  });
  const result = await GET({
    url, request: new Request(url, { headers: { authorization } }),
    platform: { env: { PUBLIC_SUPABASE_URL: 'https://example.supabase.co', PUBLIC_SUPABASE_ANON_KEY: 'anon-key' } },
    locals: { requestId: 'team' },
  } as unknown as Parameters<typeof GET>[0]);
  expect(result.status).toBe(200);
  const { items } = await result.json() as { items: TeamItem[] };
  expect(items).toEqual([
    expect.objectContaining({ workspace_id: a, roles: ['Actor', 'Sound'], project_ids: ['p1'] }),
    expect.objectContaining({ workspace_id: b, roles: ['Director'], project_ids: ['p2'] }),
  ]);
});
