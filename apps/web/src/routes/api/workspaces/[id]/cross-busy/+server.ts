/** PUT /api/workspaces/[id]/cross-busy — opt-in blind busy projection into this workspace (ADR-351 P4). */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';

const UUID = v.pipe(v.string(), v.uuid());
const Body = v.object({ enabled: v.boolean() });

export const PUT: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const parsedId = v.safeParse(UUID, params.id ?? '');
  if (!parsedId.success) return jsonNoStore({ error: 'invalid_id' }, 400);

  const parsed = v.safeParse(Body, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    await pgPostRpc(platform.env as unknown as SupabaseEnv, 'set_my_cross_workspace_busy', jwt, {
      p_workspace_id: parsedId.output,
      p_enabled: parsed.output.enabled,
    });
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PUT /api/workspaces/[id]/cross-busy', requestId: locals.requestId },
      {
        codes: {
          '42501': { status: 403, error: 'forbidden' },
        },
        passUpstream: [401, 403],
      },
    );
  }
};
