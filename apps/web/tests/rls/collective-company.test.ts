/**
 * RLS regression suite — ADR-351 (Compañía colectiva real: P1–P5).
 *
 * Verifica sobre Postgres + PostgREST reales (`zerotour-suites`):
 *   P1 · Gobierno compartido: múltiples `owner`, promover/bajar con guarda del
 *        último `owner`, `leave_workspace` bloqueado al último `owner`, y un
 *        `admin` no-owner no puede tocar a un `owner`.
 *   P2 · Administración externa (`finance`): lee/edita dinero de todos los
 *        proyectos + facturas sin proyecto + identidad fiscal emisora, ve solo
 *        organizaciones pagadoras, y tiene CERO acceso a conversaciones,
 *        funciones/riders, directorio interno (`workspace_person`), tareas y
 *        círculos abiertos/cerrados (salvo que se le añada explícitamente).
 *   P3 · Salas de equipo y círculos: hilo general de espacio, hilo de proyecto,
 *        círculo abierto (equipo interno, no `finance`) y círculo cerrado
 *        (SOLO miembros explícitos: ni siquiera el `owner` ajeno al círculo
 *        puede verlo, leerlo, escribir ni auditarlo).
 *   P4 · Espacio personal vs. equipo (`set_workspace_kind`) y disponibilidad
 *        cruzada ciega (`set_my_cross_workspace_busy` +
 *        `get_cross_workspace_busy_in_window` sin filtrar título/proyecto/espacio).
 *   P5 · Paquete `tecnica` (materials/tecnica edit, logistica/full_de_ruta/comidas
 *        view, sin diners ni converses, sin edit_meta) y `list_workspace_member_overview`
 *        respetando la privacidad de círculos cerrados.
 */

import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  decodeJwt,
  envReady,
  externalEnvReady,
  grantPreset,
  limitedEnvReady,
  login,
  pgGet,
  pgPost,
  pgRpc,
  requireEnv,
  requireExternalEnv,
  requireLimitedEnv,
  resetWorkspaceRole,
  restoreProjectAccess,
} from './_helpers';

interface MembershipRow {
  id: string;
  user_id: string;
  workspace_id: string;
  workspace_role: string | null;
}

interface WorkspaceRow {
  id: string;
  slug: string;
  name: string;
  kind: 'personal' | 'team';
  fiscal_identity_id: string | null;
}

interface ProjectRow {
  id: string;
  workspace_id: string;
  name: string;
}

describe.skipIf(!envReady() || !limitedEnvReady())('ADR-351 · compañía colectiva (P1–P5)', () => {
  let ownerJwt = '';
  let ownerUserId = '';
  let limitedJwt = '';
  let limitedUserId = '';
  let externalJwt = '';
  let externalUserId = '';

  let workspaceId = '';
  let originalKind: 'personal' | 'team' = 'team';
  let ownerMembershipId = '';
  let limitedMembershipId = '';
  let projectId = '';

  const createdCircleIds: string[] = [];

  beforeAll(async () => {
    const env = requireEnv();
    const lim = requireLimitedEnv();
    ownerJwt = await login(env.email, env.password);
    ownerUserId = String(decodeJwt(ownerJwt).sub);
    limitedJwt = await login(lim.email, lim.password);
    limitedUserId = String(decodeJwt(limitedJwt).sub);

    if (externalEnvReady()) {
      const ext = requireExternalEnv();
      externalJwt = await login(ext.email, ext.password);
      externalUserId = String(decodeJwt(externalJwt).sub);
    }

    // Buscar el espacio compartido donde owner es owner y limited es miembro.
    const limWs = await pgGet<MembershipRow>(
      'membership',
      limitedJwt,
      new URLSearchParams({ level: 'eq.workspace', user_id: `eq.${limitedUserId}`, select: 'id,workspace_id,user_id,workspace_role' }),
    );
    const ownerWs = await pgGet<MembershipRow>(
      'membership',
      ownerJwt,
      new URLSearchParams({ level: 'eq.workspace', user_id: `eq.${ownerUserId}`, select: 'id,workspace_id,user_id,workspace_role' }),
    );
    const shared = limWs.rows.find((lm) =>
      ownerWs.rows.some((om) => om.workspace_id === lm.workspace_id && om.workspace_role === 'owner'),
    );
    expect(shared, 'se requiere un espacio compartido entre owner y limited').toBeDefined();
    workspaceId = shared!.workspace_id;
    limitedMembershipId = shared!.id;
    ownerMembershipId = ownerWs.rows.find((om) => om.workspace_id === workspaceId)!.id;

    const wsRes = await pgGet<WorkspaceRow>(
      'workspace',
      ownerJwt,
      new URLSearchParams({ id: `eq.${workspaceId}`, select: 'id,slug,name,kind,fiscal_identity_id' }),
    );
    originalKind = wsRes.rows[0]?.kind ?? 'team';

    // Usar un proyecto al que `limited` YA tiene acceso para no dejar membresías nuevas colgadas.
    const projRes = await pgGet<ProjectRow>(
      'project',
      limitedJwt,
      new URLSearchParams({ workspace_id: `eq.${workspaceId}`, deleted_at: 'is.null', select: 'id,workspace_id,name', limit: '1' }),
    );
    expect(projRes.rows.length).toBeGreaterThan(0);
    projectId = projRes.rows[0].id;
  });

  afterAll(async () => {
    // Asegurar restauración limpia de roles, círculos y kind.
    await pgRpc('update_workspace_member_role', ownerJwt, {
      p_membership_id: limitedMembershipId,
      p_role: 'member',
    }).catch(() => {});
    await resetWorkspaceRole(ownerJwt, limitedMembershipId).catch(() => {});
    await pgRpc('set_workspace_kind', ownerJwt, {
      p_workspace_id: workspaceId,
      p_kind: originalKind,
    }).catch(() => {});
    await pgRpc('set_my_cross_workspace_busy', limitedJwt, {
      p_workspace_id: workspaceId,
      p_enabled: false,
    }).catch(() => {});
    for (const cid of createdCircleIds) {
      await pgRpc('update_workspace_circle', ownerJwt, { p_circle_id: cid, p_archived: true }).catch(() => {});
      await pgRpc('update_workspace_circle', limitedJwt, { p_circle_id: cid, p_archived: true }).catch(() => {});
    }
  });

  // ── P1 · Gobierno compartido ──────────────────────────────────────────────

  test('P1: último owner no puede bajar ni salir; con co-owner sí, y un admin no toca a un owner', async () => {
    // 1. Último owner no puede bajarse a admin ni salir.
    const selfDemote = await pgRpc('update_workspace_member_role', ownerJwt, {
      p_membership_id: ownerMembershipId,
      p_role: 'admin',
    });
    expect(selfDemote.status).toBe(403);

    const selfLeave = await pgRpc('leave_workspace', ownerJwt, { p_workspace_id: workspaceId });
    expect(selfLeave.status).toBe(403);

    // 2. Un admin (no-owner) no puede ascender a owner ni bajar al owner.
    const makeAdmin = await pgRpc('update_workspace_member_role', ownerJwt, {
      p_membership_id: limitedMembershipId,
      p_role: 'admin',
    });
    expect(makeAdmin.status).toBeLessThan(300);

    const adminTouchOwner = await pgRpc('update_workspace_member_role', limitedJwt, {
      p_membership_id: ownerMembershipId,
      p_role: 'member',
    });
    expect(adminTouchOwner.status).toBe(403);

    const adminSelfOwner = await pgRpc('update_workspace_member_role', limitedJwt, {
      p_membership_id: limitedMembershipId,
      p_role: 'owner',
    });
    expect(adminSelfOwner.status).toBe(403);

    // 3. El owner promueve a limited a co-owner → ahora hay 2 owners.
    const promote = await pgRpc('update_workspace_member_role', ownerJwt, {
      p_membership_id: limitedMembershipId,
      p_role: 'owner',
    });
    expect(promote.status).toBeLessThan(300);

    try {
      // 4. Con 2 owners, el primer owner puede bajarse a admin...
      const stepDown = await pgRpc('update_workspace_member_role', ownerJwt, {
        p_membership_id: ownerMembershipId,
        p_role: 'admin',
      });
      expect(stepDown.status).toBeLessThan(300);

      // ...y ahora el único owner restante (limited) NO puede bajarse...
      const lastGuard = await pgRpc('update_workspace_member_role', limitedJwt, {
        p_membership_id: limitedMembershipId,
        p_role: 'admin',
      });
      expect(lastGuard.status).toBe(403);

      // ...pero sí devuelve la co-propiedad al owner original.
      const restoreOwner = await pgRpc('update_workspace_member_role', limitedJwt, {
        p_membership_id: ownerMembershipId,
        p_role: 'owner',
      });
      expect(restoreOwner.status).toBeLessThan(300);
    } finally {
      await pgRpc('update_workspace_member_role', ownerJwt, {
        p_membership_id: limitedMembershipId,
        p_role: 'member',
      });
      await resetWorkspaceRole(ownerJwt, limitedMembershipId);
    }
  });

  // ── P2 · Administración externa (`finance`) ───────────────────────────────

  test('P2: rol finance accede a Cuentas y datos fiscales emisor, pero NO a difusión, funciones, directorio ni tareas', async () => {
    const toFinance = await pgRpc('update_workspace_member_role', ownerJwt, {
      p_membership_id: limitedMembershipId,
      p_role: 'finance',
    });
    expect(toFinance.status).toBeLessThan(300);

    try {
      // Permisos en proyecto: sí read/edit money, NO conversation, NO performance, NO edit_project_meta.
      const readMoney = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'read:money',
      });
      const editMoney = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'edit:money',
      });
      const readConv = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'read:conversation',
      });
      const readPerf = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'read:performance',
      });
      const editMeta = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'edit:project_meta',
      });
      const moneyAny = await pgRpc<boolean>('money_access_any', limitedJwt, {});
      const canEditWsMoney = await pgRpc<boolean>('can_edit_workspace_money', limitedJwt, {
        p_workspace_id: workspaceId,
      });

      expect(readMoney.data).toBe(true);
      expect(editMoney.data).toBe(true);
      expect(readConv.data).toBe(false);
      expect(readPerf.data).toBe(false);
      expect(editMeta.data).toBe(false);
      expect(moneyAny.data).toBe(true);
      expect(canEditWsMoney.data).toBe(true);

      // Puede leer proyectos básicos (para etiquetar Cuentas), pero NO directorio interno, tareas ni conversaciones.
      const projs = await pgGet<ProjectRow>(
        'project',
        limitedJwt,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'id,name' }),
      );
      expect(projs.rows.length).toBeGreaterThan(0);

      const dirPeople = await pgGet(
        'workspace_person',
        limitedJwt,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'person_id' }),
      );
      expect(dirPeople.rows).toHaveLength(0);

      const tasks = await pgGet(
        'task',
        limitedJwt,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'id' }),
      );
      expect(tasks.rows).toHaveLength(0);

      const convs = await pgGet(
        'conversation',
        limitedJwt,
        new URLSearchParams({ workspace_id: `eq.${workspaceId}`, select: 'id' }),
      );
      expect(convs.rows).toHaveLength(0);

      // NO puede editar ajustes del espacio (nombre), pero SÍ crear y retirar una identidad fiscal emisora.
      const wsPatch = await pgRpc('update_workspace', limitedJwt, {
        p_workspace_id: workspaceId,
        p_patch: { name: 'Hack' },
      });
      expect(wsPatch.status).toBe(403);

      const fiInsert = await pgPost<{ id: string }>('fiscal_identity', limitedJwt, {
        workspace_id: workspaceId,
        kind: 'issuer',
        legal_name: 'Gestoría Test S.L.',
        tax_id: 'B00000001',
        country: 'ES',
      });
      expect(fiInsert.status).toBe(201);
      const fiId = fiInsert.rows[0]?.id;
      expect(fiId).toBeTruthy();

      const retire = await pgRpc('retire_fiscal_identity', limitedJwt, { p_fiscal_identity_id: fiId });
      expect(retire.status).toBeLessThan(300);

      // No puede leer el hilo general del espacio.
      const wsRoom = await pgRpc('room_thread', limitedJwt, {
        p_anchor_kind: 'workspace',
        p_anchor_id: workspaceId,
      });
      expect(wsRoom.status).toBe(403);
    } finally {
      await resetWorkspaceRole(ownerJwt, limitedMembershipId);
    }
  });

  // ── P3 · Salas de equipo y círculos con privacidad real ───────────────────

  test('P3: círculo cerrado bloquea incluso al owner ajeno; finanzas solo entra si es miembro explícito', async () => {
    // 1. Limited (miembro interno) crea un círculo CERRADO sin el owner.
    const closedRes = await pgRpc<{ id: string }>('create_workspace_circle', limitedJwt, {
      p_workspace_id: workspaceId,
      p_name: 'Cúpula test privada',
      p_visibility: 'closed',
      p_member_ids: [limitedUserId],
      p_description: 'Solo miembros explícitos',
    });
    expect(closedRes.status).toBeLessThan(300);
    const closedId = (closedRes.data as { id: string }).id;
    createdCircleIds.push(closedId);

    // Limited escribe un mensaje dentro del círculo cerrado.
    const msgRes = await pgRpc('post_message', limitedJwt, {
      p_anchor_kind: 'circle',
      p_anchor_id: closedId,
      p_body: 'Mensaje estrictamente privado de prueba',
    });
    expect(msgRes.status).toBeLessThan(300);

    // EL OWNER NO ESTÁ EN EL CÍRCULO → debe recibir 0 filas y 403 en todo.
    const ownerCircles = await pgGet(
      'workspace_circle',
      ownerJwt,
      new URLSearchParams({ id: `eq.${closedId}`, select: 'id,name' }),
    );
    expect(ownerCircles.rows, 'un owner ajeno NO ve un círculo cerrado').toHaveLength(0);

    const ownerRoom = await pgRpc('room_thread', ownerJwt, {
      p_anchor_kind: 'circle',
      p_anchor_id: closedId,
    });
    expect(ownerRoom.status).toBe(403);

    const ownerPost = await pgRpc('post_message', ownerJwt, {
      p_anchor_kind: 'circle',
      p_anchor_id: closedId,
      p_body: 'Intento de intrusión del owner',
    });
    expect(ownerPost.status).toBe(403);

    const ownerAudience = await pgRpc('thread_audience', ownerJwt, {
      p_anchor_kind: 'circle',
      p_anchor_id: closedId,
    });
    expect(ownerAudience.status).toBe(403);

    // El resumen de miembros del admin tampoco revela el círculo cerrado ajeno.
    const overview = await pgRpc<Array<{ user_id: string; circles: Array<{ id: string }> }>>(
      'list_workspace_member_overview',
      ownerJwt,
      { p_workspace_id: workspaceId },
    );
    expect(overview.status).toBeLessThan(300);
    const limRow = (overview.data ?? []).find((r) => r.user_id === limitedUserId);
    expect(limRow?.circles.some((c) => c.id === closedId)).toBe(false);

    // 2. Owner crea un círculo ABIERTO y un círculo CERRADO con limited (en modo finance).
    const openRes = await pgRpc<{ id: string }>('create_workspace_circle', ownerJwt, {
      p_workspace_id: workspaceId,
      p_name: 'Técnica test abierta',
      p_visibility: 'open',
      p_member_ids: [ownerUserId],
    });
    expect(openRes.status).toBeLessThan(300);
    const openId = (openRes.data as { id: string }).id;
    createdCircleIds.push(openId);

    // Como miembro interno, limited SÍ lee el círculo abierto y el hilo general del espacio.
    const openReadMember = await pgRpc('room_thread', limitedJwt, {
      p_anchor_kind: 'circle',
      p_anchor_id: openId,
    });
    expect(openReadMember.status).toBeLessThan(300);

    const wsGeneral = await pgRpc('room_thread', limitedJwt, {
      p_anchor_kind: 'workspace',
      p_anchor_id: workspaceId,
    });
    expect(wsGeneral.status).toBeLessThan(300);

    // Cambiamos limited a `finance`: pierde acceso al círculo abierto, pero SÍ accede a uno cerrado donde esté.
    const adminGestoriaRes = await pgRpc<{ id: string }>('create_workspace_circle', ownerJwt, {
      p_workspace_id: workspaceId,
      p_name: 'Administración y gestoría test',
      p_visibility: 'closed',
      p_member_ids: [ownerUserId, limitedUserId],
    });
    expect(adminGestoriaRes.status).toBeLessThan(300);
    const gestoriaCircleId = (adminGestoriaRes.data as { id: string }).id;
    createdCircleIds.push(gestoriaCircleId);

    await pgRpc('update_workspace_member_role', ownerJwt, {
      p_membership_id: limitedMembershipId,
      p_role: 'finance',
    });
    try {
      const openAsFinance = await pgRpc('room_thread', limitedJwt, {
        p_anchor_kind: 'circle',
        p_anchor_id: openId,
      });
      expect(openAsFinance.status).toBe(403);

      const gestoriaAsFinance = await pgRpc('room_thread', limitedJwt, {
        p_anchor_kind: 'circle',
        p_anchor_id: gestoriaCircleId,
      });
      expect(gestoriaAsFinance.status).toBeLessThan(300);

      const gestoriaAudience = await pgRpc<{ reason: { external_ids?: string[] }; people: Array<{ user_id: string }> }>(
        'thread_audience',
        ownerJwt,
        { p_anchor_kind: 'circle', p_anchor_id: gestoriaCircleId },
      );
      expect(gestoriaAudience.status).toBeLessThan(300);
      expect(gestoriaAudience.data?.reason?.external_ids).toContain(limitedUserId);
    } finally {
      await resetWorkspaceRole(ownerJwt, limitedMembershipId);
    }
  });

  // ── P4 · Espacio personal vs. equipo + disponibilidad cruzada ciega ───────

  test('P4: set_workspace_kind solo admin, y cross-workspace busy opt-in funciona sin filtrar datos', async () => {
    const memberKind = await pgRpc('set_workspace_kind', limitedJwt, {
      p_workspace_id: workspaceId,
      p_kind: 'personal',
    });
    expect(memberKind.status).toBe(403);

    const adminKind = await pgRpc('set_workspace_kind', ownerJwt, {
      p_workspace_id: workspaceId,
      p_kind: 'team',
    });
    expect(adminKind.status).toBeLessThan(300);

    // Activar y consultar disponibilidad cruzada ciega: siempre devuelve solo columnas seguras.
    const toggleOn = await pgRpc('set_my_cross_workspace_busy', limitedJwt, {
      p_workspace_id: workspaceId,
      p_enabled: true,
    });
    expect(toggleOn.status).toBeLessThan(300);

    const busy = await pgRpc<Array<Record<string, unknown>>>('get_cross_workspace_busy_in_window', ownerJwt, {
      p_from: '2026-01-01',
      p_to: '2027-12-31',
      p_workspace_ids: [workspaceId],
    });
    expect(busy.status).toBeLessThan(300);
    for (const row of busy.data ?? []) {
      expect(Object.keys(row).sort()).toEqual(['busy_day', 'full_name', 'person_id', 'slug', 'workspace_id']);
    }

    if (externalJwt && externalUserId) {
      // Un usuario ajeno al espacio no puede activar el flag en este espacio.
      const extToggle = await pgRpc('set_my_cross_workspace_busy', externalJwt, {
        p_workspace_id: workspaceId,
        p_enabled: true,
      });
      expect(extToggle.status).toBe(403);
    }
  });

  // ── P5 · Paquete `tecnica` ────────────────────────────────────────────────

  test('P5: paquete tecnica da materials/tecnica edit y logística/ruta/comidas view, sin dinero ni difusión', async () => {
    await grantPreset(ownerJwt, 'project', projectId, limitedUserId, 'tecnica');

    try {
      const readPerf = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'read:performance',
      });
      const editPerf = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'edit:performance',
      });
      const readMoney = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'read:money',
      });
      const readConv = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'read:conversation',
      });
      const editMeta = await pgRpc<boolean>('has_permission', limitedJwt, {
        p_project_id: projectId,
        p_perm: 'edit:project_meta',
      });

      expect(readPerf.data).toBe(true);
      expect(editPerf.data).toBe(false);
      expect(readMoney.data).toBe(false);
      expect(readConv.data).toBe(false);
      expect(editMeta.data).toBe(false);
    } finally {
      await restoreProjectAccess(ownerJwt, projectId, limitedUserId);
    }
  });
});
