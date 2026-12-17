/** POST /api/workspaces/[id]/leave — voluntary leave from a workspace (ADR-351 P1). */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';

const UUID = v.pipe(v.string(), v.uuid());

export const POST: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const parsedId = v.safeParse(UUID, params.id ?? '');
  if (!parsedId.success) return jsonNoStore({ error: 'invalid_id' }, 400);

  try {
    await pgPostRpc(platform.env as unknown as SupabaseEnv, 'leave_workspace', jwt, {
      p_workspace_id: parsedId.output,
    });
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/workspaces/[id]/leave', requestId: locals.requestId },
      {
        codes: {
          '42501': { status: 403, error: 'forbidden' },
        },
        passUpstream: [401, 403],
      },
    );
  }
};
