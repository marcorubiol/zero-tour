/**
 * RLS regression: the music depth of a deal (236, ADR-349 block 7,
 * `20261215180000_music_depth.sql`).
 *
 * - PROMOTER: whoever edits the performance sets it on the gig's bolo
 *   (`set_performance_promoter`); its name and contact are read by the whole
 *   team, the limited fixture without `read:money` included
 *   (`get_performance_promoter`), never with money in it. An organization of
 *   another space is refused; an outsider reads nothing and writes nothing.
 * - DOOR DEAL + MERCH: 100 % money. `update_bolo_deal` needs `edit:money`;
 *   without `read:money` the bolo row stays invisible (no column leaks) and
 *   `list_money_bolos` is empty. With it, the terms and `deal_amount` read back
 *   as `private.bolo_deal_amount` computes them, and the invoice bills that
 *   amount with the promoter as payer.
 * - MUSIC RIDER: backline, input list and stage plot publish with the version
 *   and are read by a reader of the show; a performance's `rider_overrides`
 *   are read like the performance and written only by its editor.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  decodeJwt,
  envReady,
  externalEnvReady,
  limitedEnvReady,
  login,
  pgGet,
  pgPatch,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  requireLimitedEnv,
  resetProjectAccess,
  restoreProjectAccess,
  serviceDelete,
} from './_helpers';

const RUN = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const one = <T>(data: T | T[] | null): T | undefined => (Array.isArray(data) ? data[0] : (data ?? undefined));

interface Promoter {
  organization_id: string;
  name: string;
  city: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
}
interface MoneyRow {
  id: string;
  fee_amount: number | null;
  promoter_organization_id: string | null;
  promoter: { id: string; name: string } | null;
  deal_type: string;
  box_office_split_pct: number | null;
  box_office_basis: string;
  box_office_threshold: number | null;
  box_office_gross: number | null;
  box_office_deductions: number | null;
  merch_amount: number | null;
  deal_amount: number | null;
}

describe.skipIf(!envReady() || !limitedEnvReady() || !externalEnvReady())('RLS — music depth (236)', () => {
  let jwt = '';
  let limitedJwt = '';
  let extJwt = '';
  let limitedUserId = '';
  let workspaceId = '';
  let projectId = '';
  let boloId = '';
  let perfId = '';
  let orgId = '';
  let foreignOrgId = '';
  let invoiceId = '';
  const versionIds: string[] = [];

  beforeAll(async () => {
    const env = requireEnv();
    jwt = await login(env.email, env.password);
    const limited = requireLimitedEnv();
    limitedJwt = await login(limited.email, limited.password);
    const ext = requireExternalEnv();
    extJwt = await login(ext.email, ext.password);
    const sub = decodeJwt(limitedJwt).sub;
    if (typeof sub !== 'string') throw new Error('limited JWT has no subject');
    limitedUserId = sub;

    const p = await pgGet<{ id: string; workspace_id: string }>(
      'project',
      jwt,
      new URLSearchParams({
        select: 'id,workspace_id,workspace:workspace_id!inner(slug)',
        'workspace.slug': 'eq.playwright',
        slug: 'eq.zzz-e2e-collab',
        deleted_at: 'is.null',
      }),
    );
    projectId = p.rows[0]?.id ?? '';
    workspaceId = p.rows[0]?.workspace_id ?? '';
    if (!projectId) throw new Error('zzz-e2e-collab missing in playwright');

    // The fixture's fixed state: Mínim, no money facet.
    await resetProjectAccess(jwt, projectId, limitedUserId);

    const bolo = await pgRpc<{ id: string }>('create_bolo', jwt, {
      p_project_id: projectId,
      p_venue_name: `ZZZ Music Venue ${RUN}`,
      p_city: 'Girona',
      p_fee_amount: 1500,
      p_status: 'confirmed',
    });
    expect(bolo.status, bolo.error).toBe(200);
    boloId = one(bolo.data)!.id;

    const pf = await pgRpc<{ id: string }>('create_performance', jwt, {
      p_project_id: projectId,
      p_performed_at: '2026-12-28',
      p_venue_name: `ZZZ Music Venue ${RUN}`,
      p_city: 'Girona',
      p_bolo_id: boloId,
    });
    expect(pf.status, pf.error).toBe(200);
    perfId = one(pf.data)!.id;

    const org = await pgRpc<{ id: string }>('create_workspace_organization', jwt, {
      p_workspace_id: workspaceId,
      p_name: `Zzz Promotora ${RUN}`,
      p_city: 'Barcelona',
      p_email: 'booking@promotora.zzz.test',
    });
    expect(org.status, org.error).toBe(200);
    orgId = one(org.data)!.id;
  }, 60_000);

  afterAll(async () => {
    if (!jwt) return;
    if (invoiceId) await pgRpc('delete_invoice', jwt, { p_invoice_id: invoiceId }).catch(() => {});
    if (perfId) await pgRpc('delete_performance', jwt, { p_performance_id: perfId }).catch(() => {});
    if (boloId) await pgRpc('delete_bolo', jwt, { p_bolo_id: boloId }).catch(() => {});
    if (orgId) await pgRpc('delete_workspace_organization', jwt, { p_organization_id: orgId }).catch(() => {});
    if (foreignOrgId && extJwt) {
      await pgRpc('delete_workspace_organization', extJwt, { p_organization_id: foreignOrgId }).catch(() => {});
    }
    for (const id of versionIds) await serviceDelete('project_rider_version', new URLSearchParams({ id: `eq.${id}` })).catch(() => {});
    if (projectId && limitedUserId) await restoreProjectAccess(jwt, projectId, limitedUserId);
  });

  // ── Promoter ──────────────────────────────────────────────────────────────
  test('the editor sets the promoter; the team without read:money reads its name and contact', async () => {
    const set = await pgRpc<Promoter[]>('set_performance_promoter', jwt, {
      p_performance_id: perfId,
      p_organization_id: orgId,
    });
    expect(set.status, set.error).toBe(200);
    expect(one(set.data)).toMatchObject({ organization_id: orgId, name: `Zzz Promotora ${RUN}` });

    const money = await pgRpc<boolean>('has_permission', limitedJwt, { p_project_id: projectId, p_perm: 'read:money' });
    expect(money.data).toBe(false);

    const read = await pgRpc<Promoter[]>('get_performance_promoter', limitedJwt, { p_performance_id: perfId });
    expect(read.status, read.error).toBe(200);
    const row = one(read.data)!;
    expect(row).toMatchObject({ organization_id: orgId, city: 'Barcelona', email: 'booking@promotora.zzz.test' });
    // Name and contact only: never the fee, the deal or the bolo.
    expect(Object.keys(row).sort()).toEqual(['city', 'email', 'name', 'organization_id', 'phone', 'website']);
  });

  test('an outsider neither reads nor sets the promoter', async () => {
    const read = await pgRpc<Promoter[]>('get_performance_promoter', extJwt, { p_performance_id: perfId });
    expect(read.status).toBe(200);
    expect(read.data ?? []).toEqual([]);

    const set = await pgRpc('set_performance_promoter', extJwt, { p_performance_id: perfId, p_organization_id: null });
    expect(set.status).toBe(403);
  });

  test('an organization of another space is refused', async () => {
    const ws = await pgGet<{ id: string }>('workspace', extJwt, new URLSearchParams({ select: 'id', limit: '1' }));
    const extWs = ws.rows[0]?.id;
    if (!extWs) return;
    const org = await pgRpc<{ id: string }>('create_workspace_organization', extJwt, {
      p_workspace_id: extWs,
      p_name: `Zzz Ajena ${RUN}`,
    });
    if (org.status !== 200) return;
    foreignOrgId = one(org.data)!.id;
    const set = await pgRpc('set_performance_promoter', jwt, { p_performance_id: perfId, p_organization_id: foreignOrgId });
    expect(set.status).toBe(403);
  });

  // ── Door deal + merch (money) ─────────────────────────────────────────────
  test('without edit:money the deal cannot be written', async () => {
    const res = await pgRpc('update_bolo_deal', limitedJwt, {
      p_bolo_id: boloId,
      p_deal: { deal_type: 'box_office', box_office_split_pct: 70 },
    });
    expect(res.status).toBe(403);
    const ext = await pgRpc('update_bolo_deal', extJwt, { p_bolo_id: boloId, p_deal: { merch_amount: 1 } });
    expect(ext.status).toBe(403);
  });

  test('the money editor writes a hybrid deal; the base computes what it bills', async () => {
    const res = await pgRpc<MoneyRow[]>('update_bolo_deal', jwt, {
      p_bolo_id: boloId,
      p_deal: {
        deal_type: 'hybrid',
        box_office_split_pct: 60,
        box_office_basis: 'net',
        box_office_threshold: 3000,
        box_office_gross: 6000,
        box_office_deductions: 1000,
        merch_amount: 420.5,
      },
    });
    expect(res.status, res.error).toBe(200);
    // guarantee 1500 + (5000 − 3000) × 60 % = 2700; merch apart.
    expect(Number(one(res.data)!.deal_amount)).toBe(2700);

    const list = await pgRpc<MoneyRow[]>('list_money_bolos', jwt, { p_project_ids: [projectId], p_limit: 500 });
    expect(list.status, list.error).toBe(200);
    const row = (list.data ?? []).find((b) => b.id === boloId)!;
    expect(row).toMatchObject({ deal_type: 'hybrid', box_office_basis: 'net', promoter_organization_id: orgId });
    expect(Number(row.merch_amount)).toBe(420.5);
    expect(Number(row.deal_amount)).toBe(2700);
    expect(row.promoter?.name).toBe(`Zzz Promotora ${RUN}`);
  });

  test('the base holds the bounds: a split over 100 or negative money is refused, a typo too', async () => {
    for (const deal of [
      { box_office_split_pct: 101 },
      { box_office_gross: -1 },
      { merch_amount: -0.01 },
      { deal_type: 'percent' },
      { box_office_basis: 'both' },
    ]) {
      const res = await pgRpc('update_bolo_deal', jwt, { p_bolo_id: boloId, p_deal: deal });
      expect(res.status, JSON.stringify(deal)).toBe(400);
    }
    const unknown = await pgRpc('update_bolo_deal', jwt, { p_bolo_id: boloId, p_deal: { fee_amount: 1 } });
    expect(unknown.status).toBe(400);
  });

  test('without read:money no deal column is reachable', async () => {
    const direct = await pgGet<MoneyRow>(
      'bolo',
      limitedJwt,
      new URLSearchParams({ id: `eq.${boloId}`, select: 'id,deal_type,box_office_gross,merch_amount,promoter_organization_id' }),
    );
    expect(direct.status).toBe(200);
    expect(direct.rows).toHaveLength(0);

    const list = await pgRpc<MoneyRow[]>('list_money_bolos', limitedJwt, { p_project_ids: [projectId], p_limit: 50 });
    expect(list).toMatchObject({ status: 200, data: [] });

    const ext = await pgGet<MoneyRow>('bolo', extJwt, new URLSearchParams({ id: `eq.${boloId}`, select: 'id' }));
    expect(ext.rows).toHaveLength(0);
  });

  test('the invoice bills the deal amount, with the promoter as payer by default', async () => {
    const res = await pgRpc<{ id: string; subtotal: number; payer_organization_id: string | null }>(
      'create_invoice_from_bolo',
      jwt,
      { p_bolo_id: boloId, p_doc_type: 'proforma' },
    );
    expect(res.status, res.error).toBe(200);
    const inv = one(res.data)!;
    invoiceId = inv.id;
    expect(Number(inv.subtotal)).toBe(2700);
    expect(inv.payer_organization_id).toBe(orgId);
  });

  // ── Music rider ───────────────────────────────────────────────────────────
  test('backline, input list and stage plot publish with the version; a reader of the show reads them', async () => {
    const v = await pgRpc<{ id: string; version: number }>('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: `Rider música ${RUN}`,
      p_backline: [{ category: 'Amps', item: 'Fender Twin', provided_by: 'venue', notes: '' }],
      p_input_list: [{ channel: 1, source: 'Kick', mic: 'Beta 91A', insert: '', phantom: true, monitor: '', notes: '' }],
      p_stage_plot_path: 'https://example.org/plot.pdf',
      p_stage_plot_name: 'plot.pdf',
    });
    expect(v.status, v.error).toBe(200);
    const id = one(v.data)!.id;
    versionIds.push(id);

    const read = await pgGet<{ backline: unknown[]; input_list: unknown[]; stage_plot_path: string }>(
      'project_rider_version',
      limitedJwt,
      new URLSearchParams({ id: `eq.${id}`, select: 'backline,input_list,stage_plot_path' }),
    );
    expect(read.status).toBe(200);
    expect(read.rows[0]?.backline).toHaveLength(1);
    expect(read.rows[0]?.input_list).toHaveLength(1);
    expect(read.rows[0]?.stage_plot_path).toBe('https://example.org/plot.pdf');

    const ext = await pgGet('project_rider_version', extJwt, new URLSearchParams({ id: `eq.${id}`, select: 'id' }));
    expect(ext.rows).toHaveLength(0);
  });

  test('a plain publish (the five arguments of before) still works and leaves the blocks empty', async () => {
    const v = await pgRpc<{ id: string; backline: unknown[]; input_list: unknown[] }>('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: `Rider sin bloques ${RUN}`,
      p_summary: null,
      p_file_url: null,
      p_change_note: null,
    });
    expect(v.status, v.error).toBe(200);
    versionIds.push(one(v.data)!.id);
    expect(one(v.data)!.backline).toEqual([]);
    expect(one(v.data)!.input_list).toEqual([]);
  });

  test('a stage plot that is not a link nor a file of this space is refused', async () => {
    const v = await pgRpc('publish_project_rider_version', jwt, {
      p_project_id: projectId,
      p_title: `Rider malo ${RUN}`,
      p_stage_plot_path: 'javascript:alert(1)',
    });
    expect(v.status).toBe(400);
  });

  test('rider_overrides: the editor writes them, the team reads them, nobody else', async () => {
    const overrides = { backline: [], stage_plot_note: 'Sin tarima' };
    const w = await pgPatch<{ rider_overrides: unknown }>(
      'performance',
      jwt,
      { rider_overrides: overrides },
      new URLSearchParams({ id: `eq.${perfId}`, select: 'rider_overrides' }),
    );
    expect(w.status).toBe(200);
    expect(w.rows[0]?.rider_overrides).toEqual(overrides);

    const read = await pgGet<{ rider_overrides: unknown }>(
      'performance',
      limitedJwt,
      new URLSearchParams({ id: `eq.${perfId}`, select: 'rider_overrides' }),
    );
    expect(read.status).toBe(200);
    expect(read.rows[0]?.rider_overrides).toEqual(overrides);

    const ext = await pgPatch(
      'performance',
      extJwt,
      { rider_overrides: { stage_plot_note: 'ajeno' } },
      new URLSearchParams({ id: `eq.${perfId}`, select: 'id' }),
    );
    expect(ext.rows).toHaveLength(0);

    const bad = await pgPatch(
      'performance',
      jwt,
      { rider_overrides: ['not', 'an', 'object'] },
      new URLSearchParams({ id: `eq.${perfId}`, select: 'id' }),
    );
    expect(bad.status).toBe(400);
  });
});
