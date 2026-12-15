/**
 * GET  /api/performances/:key/rider — what this venue has of the show's
 *      master rider: the latest master version, this performance's history
 *      (`sent` and `adaptation`), the diff (`riderDiffState`: none, unsent,
 *      current, outdated) and whether the caller may write.
 *      236: also `overrides`, this gig's variations of the music blocks
 *      (`performance.rider_overrides`; `{}` = as the master).
 * PUT  /api/performances/:key/rider — `{ overrides: {...} | null }`: save this
 *      gig's variations (backline, input list, stage plot note) without
 *      touching the master. Written like the performance (`edit:performance`,
 *      RLS `performance_update`).
 * POST /api/performances/:key/rider — `{ kind: 'sent' }` marks the latest
 *      master version as sent to the venue; `{ kind: 'adaptation', note }`
 *      logs a venue adaptation. The server picks the version, never the client.
 *
 * Tarea 199, `20261201210000_master_rider_versions`.
 */

import type { RequestHandler } from './$types';
import * as v from 'valibot';
import { extractAccessToken } from '$lib/auth';
import { PostgrestError, pgGet, pgPatch, pgPostRpc, type SupabaseEnv } from '$lib/supabase';
import { resolvePerformanceId } from '$lib/server/performance-bundle';
import { pgErrorResponse } from '$lib/server/errors';
import { json } from '$lib/server/http';
import { riderDiffState, type RiderEvent, type RiderVersion } from '$lib/rider-version';
import { canEditProject, getRiderVersions, parseBody, RIDER_ERROR_CODES, RIDER_EVENT_COLS } from '$lib/server/rider';
import { readOverrides, RiderOverridesSchema } from '$lib/rider-tech';

const OverridesSchema = v.object({ overrides: v.nullable(RiderOverridesSchema) });

/** This gig's variations; a base without 20261215180000 has none (42703). */
async function readPerformanceOverrides(env: SupabaseEnv, jwt: string, perfId: string): Promise<unknown> {
  try {
    const { data } = await pgGet<{ rider_overrides: unknown }>(env, 'performance', jwt, {
      search: { select: 'rider_overrides', id: `eq.${perfId}`, deleted_at: 'is.null', limit: '1' },
    });
    return data[0]?.rider_overrides ?? null;
  } catch (err) {
    if (err instanceof PostgrestError && err.code === '42703') return null;
    throw err;
  }
}

const EventSchema = v.variant('kind', [
  v.object({ kind: v.literal('sent'), note: v.optional(v.nullable(v.pipe(v.string(), v.trim(), v.maxLength(1000)))) }),
  v.object({ kind: v.literal('adaptation'), note: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(1000)) }),
]);

export const GET: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  try {
    const perfId = await resolvePerformanceId(env, jwt, params.key, url.searchParams.get('ws'));
    if (!perfId) return json({ error: 'not_found' }, 404);
    const perf = await pgGet<{ project_id: string }>(env, 'performance', jwt, {
      search: { select: 'project_id', id: `eq.${perfId}`, deleted_at: 'is.null', limit: '1' },
    });
    const projectId = perf.data[0]?.project_id;
    if (!projectId) return json({ error: 'not_found' }, 404);

    const [latest, events, canEdit, overrides] = await Promise.all([
      getRiderVersions(env, jwt, { project_id: `eq.${projectId}`, order: 'version.desc', limit: '1' }),
      pgGet<RiderEvent>(env, 'performance_rider_event', jwt, {
        search: { select: RIDER_EVENT_COLS, performance_id: `eq.${perfId}`, order: 'created_at.desc,id.desc', limit: '100' },
      }),
      canEditProject(env, jwt, projectId),
      readPerformanceOverrides(env, jwt, perfId),
    ]);
    const master: RiderVersion | null = latest[0] ?? null;
    const diff = riderDiffState(master, events.data);
    return json({
      project_id: projectId,
      latest: master,
      events: events.data,
      diff,
      outdated: diff.status === 'outdated',
      can_edit: canEdit,
      overrides: readOverrides(overrides),
    });
  } catch (err) {
    return pgErrorResponse(err, { route: 'GET /api/performances/[key]/rider', requestId: locals.requestId });
  }
};

export const POST: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const body = await parseBody(request, EventSchema);
  if (!body.ok) return body.response;

  try {
    const perfId = await resolvePerformanceId(env, jwt, params.key, url.searchParams.get('ws'));
    if (!perfId) return json({ error: 'not_found' }, 404);
    const { data } = await pgPostRpc<RiderEvent>(env, 'record_performance_rider_event', jwt, {
      p_performance_id: perfId,
      p_kind: body.value.kind,
      p_note: body.value.note || null,
    });
    const row = data[0];
    if (!row) return json({ error: 'rpc_empty_result' }, 502);
    const { id, kind, version_number, note, created_at } = row;
    return json({ event: { id, kind, version_number, note, created_at } }, 201);
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'POST /api/performances/[key]/rider', requestId: locals.requestId },
      { codes: RIDER_ERROR_CODES },
    );
  }
};

export const PUT: RequestHandler = async ({ request, params, url, platform, locals }) => {
  if (!platform?.env) return json({ error: 'platform_unavailable' }, 500);
  const env = platform.env as unknown as SupabaseEnv;
  const jwt = extractAccessToken(request);
  if (!jwt) return json({ error: 'missing_authorization' }, 401);

  const body = await parseBody(request, OverridesSchema);
  if (!body.ok) return body.response;
  const value = body.value.overrides;
  // An empty variation is no variation: the gig goes back to the master.
  const stored = value && Object.keys(value).some((k) => value[k as keyof typeof value] !== undefined) ? value : null;

  try {
    const perfId = await resolvePerformanceId(env, jwt, params.key, url.searchParams.get('ws'));
    if (!perfId) return json({ error: 'not_found' }, 404);
    const { data } = await pgPatch<{ id: string; rider_overrides: unknown }>(
      env,
      'performance',
      jwt,
      { rider_overrides: stored },
      { search: new URLSearchParams({ id: `eq.${perfId}`, deleted_at: 'is.null', select: 'id,rider_overrides' }) },
    );
    // RLS: no row back is no `edit:performance` (or no performance).
    if (data.length === 0) return json({ error: 'not_found' }, 404);
    return json({ overrides: readOverrides(data[0].rider_overrides) });
  } catch (err) {
    return pgErrorResponse(
      err,
      { route: 'PUT /api/performances/[key]/rider', requestId: locals.requestId },
      { codes: RIDER_ERROR_CODES },
    );
  }
};
