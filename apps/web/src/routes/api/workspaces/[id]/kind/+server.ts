/** PATCH /api/workspaces/[id]/kind — switch personal vs team space kind (ADR-351 P4). */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';

const UUID = v.pipe(v.string(), v.uuid());
const Body = v.object({ kind: v.picklist(['personal', 'team']) });

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const parsedId = v.safeParse(UUID, params.id ?? '');
  if (!parsedId.success) return jsonNoStore({ error: 'invalid_id' }, 400);

  const parsed = v.safeParse(Body, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc(platform.env as unknown as SupabaseEnv, 'set_workspace_kind', jwt, {
      p_workspace_id: parsedId.output,
      p_kind: parsed.output.kind,
    });
    return jsonNoStore({ workspace: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/workspaces/[id]/kind', requestId: locals.requestId },
      {
        codes: {
          '42501': { status: 403, error: 'forbidden' },
          P0002: { status: 404, error: 'not_found' },
        },
        passUpstream: [401, 403],
      },
    );
  }
};
