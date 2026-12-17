/** POST /api/circles — create a workspace communication circle (ADR-351 P3). */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';

const UUID = v.pipe(v.string(), v.uuid());
const Body = v.object({
  workspace_id: UUID,
  name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80)),
  visibility: v.optional(v.picklist(['open', 'closed']), 'open'),
  member_ids: v.optional(v.array(UUID)),
  description: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(280)))),
});

export const POST: RequestHandler = async ({ request, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);

  const parsed = v.safeParse(Body, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc(platform.env as unknown as SupabaseEnv, 'create_workspace_circle', jwt, {
      p_workspace_id: parsed.output.workspace_id,
      p_name: parsed.output.name,
      p_visibility: parsed.output.visibility,
      p_member_ids: parsed.output.member_ids ?? null,
      p_description: parsed.output.description ?? null,
    });
    return jsonNoStore({ circle: data[0] ?? null }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/circles', requestId: locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'invalid_input' },
          '42501': { status: 403, error: 'forbidden' },
        },
        passUpstream: [401, 403],
      },
    );
  }
};
