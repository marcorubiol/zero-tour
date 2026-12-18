/**
 * GET /api/workspaces/[id]/members — lightweight accepted member list for
 * internal workspace members (used to pick participants in circles; no emails
 * or invitations are exposed).
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';

const UUID = v.pipe(v.string(), v.uuid());

interface MemberRow {
  user_id: string;
  display_name: string;
  role: 'owner' | 'admin' | 'member' | 'viewer' | 'guest';
}

export const GET: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const parsedId = v.safeParse(UUID, params.id ?? '');
  if (!parsedId.success) return jsonNoStore({ error: 'invalid_id' }, 400);

  try {
    const { data } = await pgPostRpc<MemberRow>(
      platform.env as unknown as SupabaseEnv,
      'list_workspace_members',
      jwt,
      { p_workspace_id: parsedId.output },
    );
    return jsonNoStore({ items: data });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'GET /api/workspaces/[id]/members', requestId: locals.requestId },
      { passUpstream: [401, 403] },
    );
  }
};
