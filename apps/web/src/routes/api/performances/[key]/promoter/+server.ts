/**
 * GET /api/performances/:key/promoter — who contracts this gig when it is not
 *     the venue (236, ADR-349 block 7): the promoter's name and public contact,
 *     for everyone who reads the performance, with or without `read:money`
 *     (`get_performance_promoter`, SECURITY DEFINER: never the fee, never the
 *     deal). `{ promoter: null }` when there is none.
 * PUT /api/performances/:key/promoter — `{ organization_id: uuid | null }`:
 *     set or clear it on the gig's bolo (`set_performance_promoter`,
 *     `edit:performance`; the organization must be of the same space).
 *
 * `20261215180000_music_depth.sql`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PostgrestError, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { resolvePerformanceId } from '$lib/server/performance-bundle';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { parseBody } from '$lib/server/rider';
import type { PerformancePromoter } from '$lib/promoter';

const PutSchema = v.object({
  organization_id: v.nullable(v.pipe(v.string(), v.uuid())),
});

export const GET: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  try {
    const perfId = await resolvePerformanceId(env, jwt, params.key, url.searchParams.get('ws'));
    if (!perfId) return json({ error: 'not_found' }, 404);
    try {
      const { data } = await pgPostRpc<PerformancePromoter>(env, 'get_performance_promoter', jwt, {
        p_performance_id: perfId,
      });
      return json({ promoter: data[0] ?? null });
    } catch (err) {
      // A base without 20261215180000 has no RPC yet (PGRST202 / 42883): no promoter, not a fault.
      if (err instanceof PostgrestError && (err.code === 'PGRST202' || err.code === '42883')) {
        return json({ promoter: null });
      }
      throw err;
    }
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/promoter', requestId: locals.requestId });
  }
};

export const PUT: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const body = await parseBody(request, PutSchema);
  if (!body.ok) return body.response;

  try {
    const perfId = await resolvePerformanceId(env, jwt, params.key, url.searchParams.get('ws'));
    if (!perfId) return json({ error: 'not_found' }, 404);
    const { data } = await pgPostRpc<PerformancePromoter>(env, 'set_performance_promoter', jwt, {
      p_performance_id: perfId,
      p_organization_id: body.value.organization_id,
    });
    return json({ promoter: data[0] ?? null });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PUT /api/performances/[key]/promoter', requestId: locals.requestId },
      {
        codes: {
          '42501': { status: 403, error: 'forbidden', hint: 'edit:performance required; the organization must be of this space.' },
          P0002: { status: 409, error: 'no_bolo', hint: 'The performance has no bolo yet.' },
        },
      },
    );
  }
};
