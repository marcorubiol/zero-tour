/** PATCH & PUT /api/circles/[id] — edit/archive a circle or replace its members (ADR-351 P3). */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore } from '$lib/server/http';

const UUID = v.pipe(v.string(), v.uuid());
const PatchBody = v.object({
  name: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(80))),
  description: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(280)))),
  archived: v.optional(v.boolean()),
});
const MembersBody = v.object({
  user_ids: v.array(UUID),
});

export const PATCH: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const parsedId = v.safeParse(UUID, params.id ?? '');
  if (!parsedId.success) return jsonNoStore({ error: 'invalid_id' }, 400);

  const parsed = v.safeParse(PatchBody, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    const { data } = await pgPostRpc(platform.env as unknown as SupabaseEnv, 'update_workspace_circle', jwt, {
      p_circle_id: parsedId.output,
      p_name: parsed.output.name ?? null,
      p_description: parsed.output.description ?? null,
      p_archived: parsed.output.archived ?? null,
    });
    return jsonNoStore({ circle: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PATCH /api/circles/[id]', requestId: locals.requestId },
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

export const PUT: RequestHandler = async ({ request, params, platform, locals }) => {
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  const parsedId = v.safeParse(UUID, params.id ?? '');
  if (!parsedId.success) return jsonNoStore({ error: 'invalid_id' }, 400);

  const parsed = v.safeParse(MembersBody, await request.json().catch(() => null));
  if (!parsed.success) return jsonNoStore({ error: 'invalid_body' }, 400);

  try {
    await pgPostRpc(platform.env as unknown as SupabaseEnv, 'set_workspace_circle_members', jwt, {
      p_circle_id: parsedId.output,
      p_user_ids: parsed.output.user_ids,
    });
    return new Response(null, { status: 204 });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PUT /api/circles/[id]', requestId: locals.requestId },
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
