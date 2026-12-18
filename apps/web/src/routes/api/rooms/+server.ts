/** GET /api/rooms — team rooms (workspace general, circles, projects) visible to the caller (ADR-351 P3). */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { decodeJwtPayload } from '$lib/server/auth';
import { authorNames } from '$lib/server/threads';
import { json } from '$lib/server/http';
import type { WorkspaceRoom } from '$lib/threads';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseUuidList(raw: string | null): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => UUID_RE.test(s)))];
}

export const GET: RequestHandler = async ({ request, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);
  const me = decodeJwtPayload(jwt)?.sub;
  if (typeof me !== 'string') return json({ error: 'missing_authorization' }, 401);

  const workspaceIds = parseUuidList(url.searchParams.get('workspace_ids'));
  const projectIds = parseUuidList(url.searchParams.get('project_ids'));

  try {
    const { data } = await pgPostRpc<WorkspaceRoom[]>(env, 'list_workspace_rooms', jwt, {
      p_workspace_ids: workspaceIds.length > 0 ? workspaceIds : null,
      p_project_ids: projectIds.length > 0 ? projectIds : null,
    });
    const rooms = Array.isArray(data[0]) ? data[0] : [];
    const authors = await authorNames(
      env,
      jwt,
      rooms.map((r) => r.last_message?.author_id ?? null),
    );
    return json({ me, rooms, authors });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/rooms', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};
