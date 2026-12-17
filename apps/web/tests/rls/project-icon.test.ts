/**
 * RLS regression: `project.icon` (`20261215200000_project_icon.sql`).
 *
 * - An editor sets a curated geometric icon via `update_project`, reads it
 *   back, and clears it to NULL with `''` or `null`.
 * - An invalid icon value is rejected by `project_icon_check` (23514).
 * - An outsider without `edit:project_meta` is refused (42501).
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  envReady,
  externalEnvReady,
  login,
  pgGet,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  serviceDelete,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe.skipIf(!envReady() || !externalEnvReady())('RLS — project.icon', () => {
  let jwt = '';
  let externalJwt = '';
  let workspaceId = '';
  let projectId = '';

  beforeAll(async () => {
    const env = requireEnv();
    const ext = requireExternalEnv();
    jwt = await login(env.email, env.password);
    externalJwt = await login(ext.email, ext.password);

    const ws = await pgGet<{ id: string }>(
      'workspace',
      jwt,
      new URLSearchParams({
        select: 'id',
        deleted_at: 'is.null',
        limit: '1',
      }),
    );
    expect(ws.status).toBe(200);
    workspaceId = ws.rows[0]!.id;

    const created = await pgRpc<{ id: string; icon: string | null }>('create_project', jwt, {
      p_workspace_id: workspaceId,
      p_name: `Icon Test ${RUN}`,
      p_slug: `icon-test-${RUN}`,
    });
    expect(created.status).toBe(200);
    const row = Array.isArray(created.data) ? created.data[0]! : created.data!;
    projectId = row.id;
    expect(row.icon).toBeNull();
  });

  afterAll(async () => {
    if (projectId) await serviceDelete('project', new URLSearchParams({ id: `eq.${projectId}` }));
  });

  test('editor sets and clears icon via update_project', async () => {
    const set = await pgRpc<{ id: string; icon: string | null }>('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { icon: 'pulse' },
    });
    expect(set.status).toBe(200);
    const updated = Array.isArray(set.data) ? set.data[0]! : set.data!;
    expect(updated.icon).toBe('pulse');

    const cleared = await pgRpc<{ id: string; icon: string | null }>('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { icon: '' },
    });
    expect(cleared.status).toBe(200);
    const reset = Array.isArray(cleared.data) ? cleared.data[0]! : cleared.data!;
    expect(reset.icon).toBeNull();
  });

  test('rejects invalid icon names via CHECK constraint', async () => {
    const bad = await pgRpc('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { icon: 'not-a-valid-icon' },
    });
    expect(bad.status).toBe(400);
  });

  test('outsider cannot update project icon', async () => {
    const denied = await pgRpc('update_project', externalJwt, {
      p_project_id: projectId,
      p_patch: { icon: 'stage' },
    });
    expect([400, 403]).toContain(denied.status);
  });

  test('editor sets mark_mode, mark_url and mark_style via update_project', async () => {
    const logoUrl = `/m/pr/${projectId}/mark/0123456789abcdef0123456789abcdef-256x256.png`;
    const set = await pgRpc<{
      id: string;
      mark_mode: string;
      mark_url: string | null;
      mark_style: string;
    }>('update_project', jwt, {
      p_project_id: projectId,
      p_patch: {
        mark_mode: 'logo',
        mark_url: logoUrl,
        mark_style: 'silhouette',
      },
    });
    expect(set.status).toBe(200);
    const updated = Array.isArray(set.data) ? set.data[0]! : set.data!;
    expect(updated.mark_mode).toBe('logo');
    expect(updated.mark_url).toBe(logoUrl);
    expect(updated.mark_style).toBe('silhouette');

    const mono = await pgRpc<{
      id: string;
      mark_mode: string;
      mark_url: string | null;
      mark_style: string;
    }>('update_project', jwt, {
      p_project_id: projectId,
      p_patch: {
        mark_mode: 'monogram',
        mark_url: null,
        mark_style: 'original',
      },
    });
    expect(mono.status).toBe(200);
    const cleared = Array.isArray(mono.data) ? mono.data[0]! : mono.data!;
    expect(cleared.mark_mode).toBe('monogram');
    expect(cleared.mark_url).toBeNull();
    expect(cleared.mark_style).toBe('original');
  });

  test('rejects invalid mark_mode, mark_style and external mark_url via CHECK constraints', async () => {
    const badMode = await pgRpc('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { mark_mode: 'emoji' },
    });
    expect(badMode.status).toBe(400);

    const badStyle = await pgRpc('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { mark_style: 'neon' },
    });
    expect(badStyle.status).toBe(400);

    const badExternal = await pgRpc('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { mark_url: 'https://evil.example/logo.png' },
    });
    expect(badExternal.status).toBe(400);

    const wrongScope = await pgRpc('update_project', jwt, {
      p_project_id: projectId,
      p_patch: { mark_url: '/m/ws/00000000-0000-0000-0000-000000000001/mark/0123456789abcdef-256x256.png' },
    });
    expect(wrongScope.status).toBe(400);
  });

  test('outsider cannot update project mark fields', async () => {
    const denied = await pgRpc('update_project', externalJwt, {
      p_project_id: projectId,
      p_patch: { mark_mode: 'monogram' },
    });
    expect([400, 403]).toContain(denied.status);
  });
});
