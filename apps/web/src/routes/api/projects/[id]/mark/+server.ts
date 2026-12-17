/**
 * Custom show logo upload & removal (2026-12-17).
 *
 * Lives in `project.mark_url` as a Zerø Tour public media path
 * (`/m/pr/<project_id>/mark/<sha>-<w>x<h>.png`, R2).
 *
 * POST (raw PNG body, shrunk client-side to ≤256×256) → checks `edit:project_meta`
 *   BEFORE touching R2, writes to `public/pr/<id>/mark/...`, stores `mark_url`
 *   via `update_project` → `{ mark_url }`.
 * DELETE → clears `mark_url` via `update_project` → `{ mark_url: null }`.
 */

import type { RequestHandler } from './$types';
import { extractAccessToken } from '$lib/auth';
import { pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { pgErrorResponse } from '$lib/server/errors';
import { jsonNoStore, UUID_RE } from '$lib/server/http';
import { putPublicImage, readUpload, rejectImage } from '$lib/server/media';
import { editableProjectIds } from '$lib/server/project-editable';

type Ctx = Parameters<RequestHandler>[0];

async function guard(event: Ctx): Promise<{ env: SupabaseEnv; jwt: string; id: string } | Response> {
  const { request, params, platform } = event;
  if (!platform?.env) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  const jwt = extractAccessToken(request);
  if (!jwt) return jsonNoStore({ error: 'missing_authorization' }, 401);
  if (!UUID_RE.test(params.id)) return jsonNoStore({ error: 'invalid_id' }, 400);
  return { env: platform.env as unknown as SupabaseEnv, jwt, id: params.id.toLowerCase() };
}

export const POST: RequestHandler = async (event) => {
  const g = await guard(event);
  if (g instanceof Response) return g;
  const bucket = event.platform?.env?.MEDIA;
  if (!bucket) return jsonNoStore({ error: 'platform_unavailable' }, 500);
  try {
    const editable = await editableProjectIds(g.env, g.jwt);
    if (!editable.has(g.id)) return jsonNoStore({ error: 'forbidden' }, 403);
    const bytes = await readUpload(event.request, 'mark');
    if (bytes === 'too_large') return jsonNoStore({ error: 'too_large' }, 413);
    const why = rejectImage(bytes, 'mark');
    if (why) return jsonNoStore({ error: why }, why === 'too_large' ? 413 : 415);
    const url = await putPublicImage(bucket, g.id, 'mark', bytes, 'pr');
    const { data } = await pgPostRpc<{ mark_url: string | null }>(g.env, 'update_project', g.jwt, {
      p_project_id: g.id,
      p_patch: { mark_url: url },
    });
    return jsonNoStore({ mark_url: data[0]?.mark_url ?? url });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/projects/[id]/mark', requestId: event.locals.requestId },
      {
        codes: {
          '22023': { status: 400, error: 'rpc_error' },
          '23514': { status: 400, error: 'rpc_error' },
          '42501': { status: 403, error: 'forbidden' },
          P0002: { status: 404, error: 'not_found' },
        },
      },
    );
  }
};

export const DELETE: RequestHandler = async (event) => {
  const g = await guard(event);
  if (g instanceof Response) return g;
  try {
    await pgPostRpc<{ mark_url: string | null }>(g.env, 'update_project', g.jwt, {
      p_project_id: g.id,
      p_patch: { mark_url: null },
    });
    return jsonNoStore({ mark_url: null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'DELETE /api/projects/[id]/mark', requestId: event.locals.requestId },
      {
        codes: {
          '42501': { status: 403, error: 'forbidden' },
          P0002: { status: 404, error: 'not_found' },
        },
      },
    );
  }
};
