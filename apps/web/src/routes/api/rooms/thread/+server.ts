/** GET /api/rooms/thread?anchor_kind=workspace|circle|project&anchor_id=... — load room thread (ADR-351 P3). */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { decodeJwtPayload } from '$lib/server/auth';
import { loadRoomThread } from '$lib/server/threads';
import { json } from '$lib/server/http';

const QuerySchema = v.object({
  anchor_kind: v.picklist(['workspace', 'circle', 'project']),
  anchor_id: v.pipe(v.string(), v.uuid()),
});

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const me = decodeJwtPayload(jwt)?.sub;
  if (typeof me !== 'string') return json({ error: 'missing_authorization' }, 401);

  const parsed = v.safeParse(QuerySchema, Object.fromEntries(url.searchParams));
  if (!parsed.success) return json({ error: 'invalid_query' }, 400);

  try {
    const view = await loadRoomThread(env, jwt, me, parsed.output.anchor_kind, parsed.output.anchor_id);
    if (!view) return json({ error: 'not_found' }, 404);
    return json(view);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/rooms/thread', requestId: locals.requestId },
      { codes: { '42501': { status: 403, error: 'forbidden_or_not_found' } } },
    );
  }
};
