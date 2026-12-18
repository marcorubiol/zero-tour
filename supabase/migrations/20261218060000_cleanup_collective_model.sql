-- ADR-351 (cleanup): unificar externos en `guest` + facetas de espacio,
-- retirar rol especial `finance`, directorio ligero de miembros para círculos,
-- filtrar espacios `personal` en Equipo/círculos y retirar `set_workspace_kind`.
--
-- Migración aditiva (no toca el enum `membership_role` en producción; el valor
-- `finance` queda sin uso y cualquier fila existente se migra a `guest` +
-- faceta de espacio `diners:edit`).
--
-- Rollback plan:
--   DROP FUNCTION IF EXISTS public.list_workspace_members(uuid);
--   DROP FUNCTION IF EXISTS public.can_manage_workspace_finance(uuid);
--   ALTER TABLE public.workspace_invitation DROP COLUMN IF EXISTS workspace_facets;
--   (y restaurar las funciones desde 20261217230000_collective_company_model.sql).

-- ============================================================================
-- 1 · INVITACIONES CON FACETAS DE ESPACIO + MIGRACIÓN DE `finance` → `guest`
-- ============================================================================

ALTER TABLE public.workspace_invitation
  ADD COLUMN IF NOT EXISTS workspace_facets jsonb;

ALTER TABLE public.workspace_invitation
  DROP CONSTRAINT IF EXISTS workspace_invitation_workspace_facets_object;

ALTER TABLE public.workspace_invitation
  ADD CONSTRAINT workspace_invitation_workspace_facets_object
  CHECK (workspace_facets IS NULL OR jsonb_typeof(workspace_facets) = 'object');

-- Migrar cualquier membresía `finance` existente a `guest` + `diners:edit`.
INSERT INTO public.membership_facet (membership_id, facet_id, verb, source, granted_by)
SELECT m.id, f.id, 'edit'::public.access_verb, 'override', m.invited_by
FROM public.membership m
JOIN public.facet f ON f.workspace_id IS NULL AND f.key = 'diners'
WHERE m.level = 'workspace'
  AND m.workspace_role = 'finance'::public.membership_role
ON CONFLICT (membership_id, facet_id) DO UPDATE
  SET verb = 'edit'::public.access_verb,
      source = 'override';

UPDATE public.membership
SET workspace_role = 'guest'::public.membership_role
WHERE level = 'workspace'
  AND workspace_role = 'finance'::public.membership_role;

UPDATE public.workspace_invitation
SET role = 'guest'::public.membership_role,
    workspace_facets = coalesce(workspace_facets, '{}'::jsonb) || jsonb_build_object('diners', 'edit')
WHERE role = 'finance'::public.membership_role
  AND accepted_at IS NULL
  AND revoked_at IS NULL;

-- ============================================================================
-- 2 · UNIFICAR EXTERNOS (`guest` + FACETAS DE ESPACIO, SIN ROL `finance`)
-- ============================================================================

CREATE OR REPLACE FUNCTION private.model_is_workspace_finance(
  p_workspace_id uuid,
  p_user_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_workspace_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.membership w
    WHERE w.level = 'workspace'
      AND w.workspace_id = p_workspace_id
      AND w.user_id = p_user_id
      AND w.accepted_at IS NOT NULL
      AND (
        w.workspace_role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1
          FROM public.membership_facet mf
          JOIN public.facet f ON f.id = mf.facet_id
          WHERE mf.membership_id = w.id
            AND f.workspace_id IS NULL
            AND f.key = 'diners'
            AND mf.verb = 'edit'
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION private.model_can_read_workspace_level_money(
  p_workspace_id uuid,
  p_user_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_workspace_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.membership w
    WHERE w.level = 'workspace'
      AND w.workspace_id = p_workspace_id
      AND w.user_id = p_user_id
      AND w.accepted_at IS NOT NULL
      AND (
        w.workspace_role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1
          FROM public.membership_facet mf
          JOIN public.facet f ON f.id = mf.facet_id
          WHERE mf.membership_id = w.id
            AND f.workspace_id IS NULL
            AND f.key = 'diners'
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_workspace_finance(p_workspace_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT private.model_is_workspace_finance(p_workspace_id, (SELECT public.current_user_id()));
$function$;

REVOKE ALL ON FUNCTION public.can_manage_workspace_finance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_workspace_finance(uuid) TO authenticated;

-- `model_has_facet`: owner/admin; o faceta explícita a nivel espacio (también
-- para `guest`, p. ej. gestoría con `diners` o prensa con `audience`); o faceta
-- a nivel proyecto para miembros no-guest (preserva ADR-334 Neon 2: un editor
-- pasado a `guest` pierde `diners`/`converses` heredados de su proyecto).
CREATE OR REPLACE FUNCTION private.model_has_facet(
  p_project_id uuid,
  p_facet text,
  p_verb public.access_verb,
  p_user_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.project p
    JOIN public.membership w
      ON w.level = 'workspace'
     AND w.workspace_id = p.workspace_id
     AND w.user_id = p_user_id
     AND w.accepted_at IS NOT NULL
    WHERE p.id = p_project_id
      AND p.deleted_at IS NULL
      AND (
        w.workspace_role IN ('owner', 'admin')
        OR EXISTS (
          SELECT 1
          FROM public.facet f
          JOIN public.membership_facet mf ON mf.membership_id = w.id AND mf.facet_id = f.id
          JOIN public.facet_level fl ON fl.facet_id = f.id AND fl.level = 'workspace'
          WHERE f.key = p_facet
            AND (f.workspace_id IS NULL OR f.workspace_id = p.workspace_id)
            AND (mf.verb = 'edit' OR mf.verb = p_verb)
        )
        OR (w.workspace_role <> 'guest' AND EXISTS (
          SELECT 1
          FROM public.facet f
          JOIN public.membership m
            ON m.user_id = p_user_id
           AND m.accepted_at IS NOT NULL
           AND m.level = 'project'
           AND m.project_id = p.id
          JOIN public.membership_facet mf ON mf.membership_id = m.id AND mf.facet_id = f.id
          JOIN public.facet_level fl ON fl.facet_id = f.id AND fl.level = 'project'
          WHERE f.key = p_facet
            AND (f.workspace_id IS NULL OR f.workspace_id = p.workspace_id)
            AND (mf.verb = 'edit' OR mf.verb = p_verb)
        ))
      )
  );
$function$;

CREATE OR REPLACE FUNCTION private.model_has_permission(p_project_id uuid, p_perm text, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_perm = 'read:money'        THEN private.model_has_facet(p_project_id, 'diners',    'view', p_user_id)
    WHEN p_perm = 'edit:money'        THEN private.model_has_facet(p_project_id, 'diners',    'edit', p_user_id)
    WHEN p_perm = 'read:conversation' THEN private.model_has_facet(p_project_id, 'converses', 'view', p_user_id)
    WHEN p_perm = 'edit:conversation' THEN private.model_has_facet(p_project_id, 'converses', 'edit', p_user_id)
    WHEN p_perm IN ('read:performance', 'edit:performance', 'edit:project_meta') THEN
      p_user_id IS NOT NULL AND EXISTS (
        SELECT 1
        FROM public.project p
        JOIN public.membership w
          ON w.level = 'workspace'
         AND w.workspace_id = p.workspace_id
         AND w.user_id = p_user_id
         AND w.accepted_at IS NOT NULL
        WHERE p.id = p_project_id
          AND p.deleted_at IS NULL
          AND (
            w.workspace_role IN ('owner', 'admin')
            OR EXISTS (
              SELECT 1
              FROM public.membership m
              WHERE m.level = 'project'
                AND m.project_id = p.id
                AND m.user_id = p_user_id
                AND m.accepted_at IS NOT NULL
                AND CASE p_perm
                      WHEN 'read:performance'  THEN true
                      WHEN 'edit:performance'  THEN m.container_verb = 'edit' AND w.workspace_role <> 'guest'
                      WHEN 'edit:project_meta' THEN m.can_edit_meta AND w.workspace_role <> 'guest'
                    END
            )
          )
      )
    ELSE private.unknown_permission(p_perm)
  END;
$function$;

-- `set_membership_facet`: un admin puede conceder/retirar `audience` y `diners`
-- a nivel espacio a cualquier rol no-admin (incluido `guest`).
CREATE OR REPLACE FUNCTION public.set_membership_facet(
  p_membership_id uuid,
  p_facet_id uuid,
  p_verb public.access_verb DEFAULT NULL::public.access_verb
) RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_m       public.membership;
  v_project uuid;
  v_key     text;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_m FROM public.membership WHERE id = p_membership_id;
  IF v_m.id IS NULL OR NOT private.can_manage_membership(v_m.id, v_caller) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
  IF v_m.level = 'workspace' AND NOT EXISTS (
    SELECT 1 FROM public.facet f
    WHERE f.id = p_facet_id AND f.workspace_id IS NULL AND f.key IN ('audience', 'diners')
  ) THEN
    RAISE EXCEPTION 'workspace-level facets are not decided yet' USING ERRCODE = '0A000';
  END IF;

  IF v_m.level <> 'workspace' THEN
    SELECT c.id INTO v_project
    FROM private.container_chain(v_m.level, private.membership_container_id(v_m)) c
    WHERE c.level = 'project';
    SELECT f.key INTO v_key FROM public.facet f WHERE f.id = p_facet_id;
    IF private.model_has_workspace_role(v_m.workspace_id, v_caller, ARRAY['guest']::public.membership_role[]) THEN
      IF v_m.level IN ('project', 'line') THEN
        RAISE EXCEPTION 'caller does not edit facets in a project' USING ERRCODE = '42501';
      END IF;
    END IF;
    IF v_m.can_edit_meta OR v_key IN ('diners', 'converses') THEN
      IF NOT private.can_grant_project_editor(v_project, v_caller) THEN
        RAISE EXCEPTION 'only an admin or Direcció of this project changes this facet' USING ERRCODE = '42501';
      END IF;
      IF p_verb IS NOT NULL AND private.model_has_workspace_role(v_m.workspace_id, v_m.user_id, ARRAY['guest']::public.membership_role[]) THEN
        RAISE EXCEPTION 'a guest does not hold this facet' USING ERRCODE = '42501';
      END IF;
      IF v_m.level = 'project'
         AND EXISTS (
           SELECT 1 FROM public.access_preset_facet pf
           WHERE pf.preset_key = 'direccio' AND pf.facet_key = v_key
             AND (p_verb IS NULL OR (pf.verb = 'edit' AND p_verb = 'view'))) THEN
        PERFORM private.guard_last_project_director(v_m.project_id, v_m.user_id, v_caller);
      END IF;
    END IF;
  END IF;

  IF p_verb IS NULL THEN
    DELETE FROM public.membership_facet
    WHERE membership_id = v_m.id AND facet_id = p_facet_id;
    RETURN;
  END IF;

  IF NOT private.model_has_facet_at(
       v_m.level, private.membership_container_id(v_m), p_facet_id, p_verb, v_caller) THEN
    RAISE EXCEPTION 'you can only grant what you hold' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.membership_facet (membership_id, facet_id, verb, source, granted_by)
  VALUES (v_m.id, p_facet_id, p_verb, 'override', v_caller)
  ON CONFLICT (membership_id, facet_id) DO UPDATE
    SET verb = EXCLUDED.verb, source = 'override', granted_by = v_caller;
END;
$function$;

-- `update_workspace_member_role`: rechazar el rol retirado `finance`.
CREATE OR REPLACE FUNCTION public.update_workspace_member_role(
  p_membership_id uuid,
  p_role public.membership_role
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller      uuid := (SELECT public.current_user_id());
  v_target      public.membership%ROWTYPE;
  v_caller_role public.membership_role;
  v_owner_count integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_role = 'finance'::public.membership_role THEN
    RAISE EXCEPTION 'finance role is retired; use guest with workspace facets' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_target
  FROM public.membership
  WHERE id = p_membership_id AND level = 'workspace';

  IF v_target.id IS NULL OR NOT public.is_workspace_admin(v_target.workspace_id) THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;

  v_caller_role := private.model_workspace_role(v_target.workspace_id, v_caller);

  IF v_target.workspace_role = 'owner' OR p_role = 'owner' THEN
    IF v_caller_role <> 'owner' THEN
      RAISE EXCEPTION 'only a workspace owner can change shared governance' USING ERRCODE = '42501';
    END IF;
    IF p_role = 'owner' AND v_target.accepted_at IS NULL THEN
      RAISE EXCEPTION 'only an accepted member can join governance' USING ERRCODE = '22023';
    END IF;
    IF v_target.workspace_role = 'owner' AND p_role <> 'owner' THEN
      SELECT count(*) INTO v_owner_count
      FROM public.membership
      WHERE level = 'workspace'
        AND workspace_id = v_target.workspace_id
        AND workspace_role = 'owner'
        AND accepted_at IS NOT NULL;
      IF v_owner_count <= 1 THEN
        RAISE EXCEPTION 'the last owner cannot step down' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  UPDATE public.membership
  SET workspace_role = p_role
  WHERE id = p_membership_id;
END;
$function$;

-- `create_workspace_invitation`: sustituir firma (sin overload) para aceptar
-- `p_workspace_facets jsonb` (`{"diners":"edit"}`, `{"audience":"view"}`, etc.)
-- y rechazar `finance`.
DROP FUNCTION IF EXISTS public.create_workspace_invitation(
  uuid, text, public.membership_role, uuid, text, integer, text
);

CREATE FUNCTION public.create_workspace_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role public.membership_role DEFAULT 'guest'::public.membership_role,
  p_project_id uuid DEFAULT NULL::uuid,
  p_project_role_code text DEFAULT NULL::text,
  p_expires_days integer DEFAULT 7,
  p_project_preset text DEFAULT NULL::text,
  p_workspace_facets jsonb DEFAULT NULL::jsonb
)
 RETURNS TABLE(id uuid, email text, role public.membership_role, project_id uuid, project_role_code text, expires_at timestamp with time zone, token text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_caller     uuid := (SELECT public.current_user_id());
  v_email      text := lower(btrim(p_email));
  v_token      text;
  v_invitation public.workspace_invitation%ROWTYPE;
  v_ws_facets  jsonb := NULL;
  v_k          text;
  v_v          text;
BEGIN
  IF v_caller IS NULL OR NOT public.is_workspace_admin(p_workspace_id) THEN
    RAISE EXCEPTION 'workspace admin required' USING ERRCODE = '42501';
  END IF;
  IF v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'valid email required' USING ERRCODE = '22023';
  END IF;
  IF p_role = 'owner' THEN
    RAISE EXCEPTION 'owner transfer is a separate operation' USING ERRCODE = '22023';
  END IF;
  IF p_role = 'finance'::public.membership_role THEN
    RAISE EXCEPTION 'finance role is retired; use guest with workspace facets' USING ERRCODE = '22023';
  END IF;
  IF p_expires_days < 1 OR p_expires_days > 30 THEN
    RAISE EXCEPTION 'expiry must be between 1 and 30 days' USING ERRCODE = '22023';
  END IF;
  IF p_workspace_facets IS NOT NULL THEN
    IF jsonb_typeof(p_workspace_facets) <> 'object' THEN
      RAISE EXCEPTION 'workspace_facets must be a json object' USING ERRCODE = '22023';
    END IF;
    IF p_role = 'admin' THEN
      RAISE EXCEPTION 'admin already holds all workspace facets' USING ERRCODE = '22023';
    END IF;
    FOR v_k, v_v IN SELECT key, value FROM jsonb_each_text(p_workspace_facets) LOOP
      IF v_k NOT IN ('diners', 'audience') OR v_v NOT IN ('view', 'edit') THEN
        RAISE EXCEPTION 'unsupported workspace facet or verb' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM jsonb_each_text(p_workspace_facets)) THEN
      v_ws_facets := p_workspace_facets;
    END IF;
  END IF;
  IF (p_project_id IS NULL) <> (p_project_role_code IS NULL) THEN
    RAISE EXCEPTION 'project and project role must be supplied together'
      USING ERRCODE = '22023';
  END IF;
  IF p_project_preset IS NOT NULL AND (
       p_project_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.access_preset ap WHERE ap.key = p_project_preset)
     ) THEN
    RAISE EXCEPTION 'project preset needs a project and must exist' USING ERRCODE = '22023';
  END IF;
  IF p_role = 'guest' AND EXISTS (
    SELECT 1 FROM public.access_preset ap WHERE ap.key = p_project_preset AND ap.can_edit_meta
  ) THEN
    RAISE EXCEPTION 'a guest does not edit a project' USING ERRCODE = '22023';
  END IF;
  IF p_project_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.project p
    JOIN public.workspace_role wr
      ON wr.workspace_id = p.workspace_id
     AND wr.code = p_project_role_code
     AND wr.archived_at IS NULL
    WHERE p.id = p_project_id
      AND p.workspace_id = p_workspace_id
      AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'project role does not belong to this workspace'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.workspace_invitation wi
  SET revoked_at = now()
  WHERE wi.workspace_id = p_workspace_id
    AND lower(wi.email::text) = v_email
    AND wi.accepted_at IS NULL
    AND wi.revoked_at IS NULL;

  v_token := replace(replace(rtrim(encode(gen_random_bytes(32), 'base64'), '='), '+', '-'), '/', '_');
  INSERT INTO public.workspace_invitation (
    workspace_id, email, role, project_id, project_role_code, project_preset,
    workspace_facets, token_hash, invited_by, expires_at
  ) VALUES (
    p_workspace_id, v_email, p_role, p_project_id, p_project_role_code,
    CASE WHEN p_project_id IS NOT NULL THEN coalesce(p_project_preset, 'minim') END,
    v_ws_facets, encode(digest(v_token, 'sha256'), 'hex'), v_caller,
    now() + make_interval(days => p_expires_days)
  )
  RETURNING * INTO v_invitation;

  RETURN QUERY SELECT
    v_invitation.id,
    v_invitation.email::text,
    v_invitation.role,
    v_invitation.project_id,
    v_invitation.project_role_code,
    v_invitation.expires_at,
    v_token;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_workspace_invitation(
  uuid, text, public.membership_role, uuid, text, integer, text, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace_invitation(
  uuid, text, public.membership_role, uuid, text, integer, text, jsonb
) TO authenticated;

-- `accept_workspace_invitation`: aplica `workspace_facets` sobre la membresía de espacio.
CREATE OR REPLACE FUNCTION public.accept_workspace_invitation(p_token text)
 RETURNS TABLE(workspace_id uuid, workspace_slug text, workspace_name text, role public.membership_role)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_caller uuid := (SELECT public.current_user_id());
  v_invitation public.workspace_invitation%ROWTYPE;
  v_workspace public.workspace%ROWTYPE;
  v_ws_membership_id uuid;
  v_accepted timestamptz;
  v_project_membership uuid;
  v_bolo_membership public.membership%ROWTYPE;
  v_bolo_membership_id uuid;
BEGIN
  SELECT wi.* INTO v_invitation
  FROM public.workspace_invitation wi
  JOIN auth.users au  -- auth-directo: la invitación se casa con el correo confirmado de la cuenta, que sólo vive ahí
    ON au.id = v_caller
   AND au.email_confirmed_at IS NOT NULL
   AND lower(au.email::text) = lower(wi.email::text)
  WHERE wi.token_hash = encode(digest(p_token, 'sha256'), 'hex')
    AND wi.accepted_at IS NULL
    AND wi.revoked_at IS NULL
    AND wi.expires_at > now()
  FOR UPDATE;

  IF v_invitation.id IS NULL THEN
    RAISE EXCEPTION 'invitation unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_workspace
  FROM public.workspace w
  WHERE w.id = v_invitation.workspace_id AND w.deleted_at IS NULL;
  IF v_workspace.id IS NULL THEN
    RAISE EXCEPTION 'invitation unavailable' USING ERRCODE = '42501';
  END IF;

  IF v_invitation.bolo_id IS NOT NULL AND (
       NOT EXISTS (SELECT 1 FROM public.bolo b WHERE b.id = v_invitation.bolo_id AND b.deleted_at IS NULL)
       OR NOT private.can_grant_preset('bolo', v_invitation.bolo_id, v_invitation.bolo_preset,
                                       v_invitation.invited_by)
     ) THEN
    RAISE EXCEPTION 'invitation unavailable' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.membership AS m (
    workspace_id, level, user_id, workspace_role, accepted_at, invited_by
  ) VALUES (
    v_invitation.workspace_id, 'workspace', v_caller, v_invitation.role, now(),
    v_invitation.invited_by
  )
  ON CONFLICT (workspace_id, user_id) WHERE level = 'workspace' DO UPDATE
  SET workspace_role = CASE
        WHEN m.accepted_at IS NULL THEN EXCLUDED.workspace_role
        ELSE m.workspace_role
      END,
      accepted_at = coalesce(m.accepted_at, EXCLUDED.accepted_at),
      invited_by = coalesce(m.invited_by, EXCLUDED.invited_by)
  RETURNING m.id, m.accepted_at INTO v_ws_membership_id, v_accepted;

  -- Facetas de espacio incluidas en la invitación (p. ej. `diners`, `audience`).
  IF v_invitation.workspace_facets IS NOT NULL THEN
    INSERT INTO public.membership_facet (membership_id, facet_id, verb, source, granted_by)
    SELECT v_ws_membership_id, f.id, kv.value::public.access_verb, 'override', v_invitation.invited_by
    FROM jsonb_each_text(v_invitation.workspace_facets) kv
    JOIN public.facet f ON f.workspace_id IS NULL AND f.key = kv.key
    WHERE kv.key IN ('diners', 'audience')
      AND kv.value IN ('view', 'edit')
    ON CONFLICT (membership_id, facet_id) DO UPDATE
      SET verb = CASE
            WHEN public.membership_facet.verb = 'edit' OR EXCLUDED.verb = 'edit'
              THEN 'edit'::public.access_verb
            ELSE 'view'::public.access_verb
          END,
          source = 'override',
          granted_by = EXCLUDED.granted_by;
  END IF;

  -- 229 (ADR-334): quien queda como invitado (lo era ya, o lo invitan así) no
  -- entra con Coordinació ni Direcció.
  IF v_invitation.project_id IS NOT NULL
     AND private.model_has_workspace_role(v_invitation.workspace_id, v_caller, ARRAY['guest']::public.membership_role[])
     AND EXISTS (SELECT 1 FROM public.access_preset ap
                 WHERE ap.key = coalesce(v_invitation.project_preset, 'minim') AND ap.can_edit_meta) THEN
    RAISE EXCEPTION 'a guest does not edit a project' USING ERRCODE = '42501';
  END IF;

  UPDATE public.membership m
  SET accepted_at = v_accepted
  WHERE m.workspace_id = v_invitation.workspace_id
    AND m.user_id = v_caller
    AND m.level <> 'workspace'
    AND m.accepted_at IS NULL;

  IF v_invitation.project_id IS NOT NULL THEN
    SELECT m.id INTO v_project_membership
    FROM public.membership m
    WHERE m.level = 'project' AND m.project_id = v_invitation.project_id AND m.user_id = v_caller;

    IF v_project_membership IS NULL THEN
      INSERT INTO public.membership (
        workspace_id, level, project_id, user_id, roles, container_verb, accepted_at, invited_by
      ) VALUES (
        v_invitation.workspace_id, 'project', v_invitation.project_id, v_caller,
        ARRAY[v_invitation.project_role_code]::text[],
        (SELECT ap.container_verb FROM public.access_preset ap
         WHERE ap.key = coalesce(v_invitation.project_preset, 'minim')),
        v_accepted, v_invitation.invited_by
      )
      RETURNING id INTO v_project_membership;
      PERFORM private.expand_preset(v_project_membership,
                                    coalesce(v_invitation.project_preset, 'minim'),
                                    v_invitation.invited_by);
    ELSE
      UPDATE public.membership m
      SET roles = (
            SELECT array_agg(DISTINCT role_code ORDER BY role_code)
            FROM unnest(m.roles || ARRAY[v_invitation.project_role_code]::text[]) AS role_code
          )
      WHERE m.id = v_project_membership;
    END IF;
  END IF;

  IF v_invitation.bolo_id IS NOT NULL THEN
    SELECT m.* INTO v_bolo_membership
    FROM public.membership m
    WHERE m.level = 'bolo' AND m.bolo_id = v_invitation.bolo_id AND m.user_id = v_caller;

    IF v_bolo_membership.id IS NULL THEN
      INSERT INTO public.membership (
        workspace_id, level, bolo_id, user_id, container_verb, accepted_at, invited_by, expires_with_bolo
      ) VALUES (
        v_invitation.workspace_id, 'bolo', v_invitation.bolo_id, v_caller,
        (SELECT ap.container_verb FROM public.access_preset ap WHERE ap.key = v_invitation.bolo_preset),
        v_accepted, v_invitation.invited_by, true
      )
      RETURNING id INTO v_bolo_membership_id;
      PERFORM private.expand_preset(v_bolo_membership_id, v_invitation.bolo_preset, v_invitation.invited_by);
    ELSIF coalesce(private.membership_ends_at(v_bolo_membership) <= now(), false) THEN
      UPDATE public.membership m
      SET expires_at = NULL, expires_with_bolo = true, accepted_at = v_accepted
      WHERE m.id = v_bolo_membership.id;
      PERFORM private.expand_preset(v_bolo_membership.id, v_invitation.bolo_preset, v_invitation.invited_by);
    END IF;
  END IF;

  IF v_invitation.person_id IS NOT NULL THEN
    UPDATE public.user_profile up
    SET person_id = v_invitation.person_id
    WHERE up.user_id = v_caller
      AND up.person_id IS NULL
      AND EXISTS (
        SELECT 1 FROM public.workspace_person wp
        WHERE wp.workspace_id = v_invitation.workspace_id
          AND wp.person_id = v_invitation.person_id
          AND wp.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.user_profile other
        WHERE other.person_id = v_invitation.person_id
      );
  END IF;

  UPDATE public.workspace_invitation
  SET accepted_at = now(), accepted_by = v_caller
  WHERE id = v_invitation.id;

  RETURN QUERY SELECT
    v_workspace.id,
    v_workspace.slug,
    v_workspace.name,
    (
      SELECT m.workspace_role
      FROM public.membership m
      WHERE m.level = 'workspace' AND m.workspace_id = v_workspace.id AND m.user_id = v_caller
    );
END;
$function$;

-- ============================================================================
-- 3 · SALAS, CÍRCULOS Y DIRECTORIO LIGERO DE MIEMBROS (SIN `personal` NI `finance`)
-- ============================================================================

-- Directorio mínimo de miembros aceptados del espacio para elegir participantes
-- en un círculo (accesible a cualquier miembro interno, sin correos ni invitaciones).
CREATE OR REPLACE FUNCTION public.list_workspace_members(p_workspace_id uuid)
 RETURNS TABLE(user_id uuid, display_name text, role public.membership_role)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
BEGIN
  IF v_caller IS NULL OR NOT public.is_workspace_internal_member(p_workspace_id) THEN
    RAISE EXCEPTION 'internal workspace member required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    m.user_id,
    coalesce(nullif(btrim(up.full_name), ''), nullif(btrim(p.full_name), ''), 'Miembro') AS display_name,
    m.workspace_role AS role
  FROM public.membership m
  LEFT JOIN public.user_profile up ON up.user_id = m.user_id
  LEFT JOIN public.person p ON p.id = up.person_id AND p.deleted_at IS NULL
  WHERE m.level = 'workspace'
    AND m.workspace_id = p_workspace_id
    AND m.accepted_at IS NOT NULL
  ORDER BY 2, 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_workspace_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_workspace_members(uuid) TO authenticated;

-- No crear círculos en un espacio `personal`.
CREATE OR REPLACE FUNCTION public.create_workspace_circle(
  p_workspace_id uuid,
  p_name text,
  p_visibility text DEFAULT 'open',
  p_member_ids uuid[] DEFAULT NULL,
  p_description text DEFAULT NULL
) RETURNS public.workspace_circle
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_name   text := btrim(coalesce(p_name, ''));
  v_desc   text := nullif(btrim(coalesce(p_description, '')), '');
  v_circle public.workspace_circle;
  v_uid    uuid;
BEGIN
  IF v_caller IS NULL
     OR NOT private.model_has_workspace_role(p_workspace_id, v_caller, ARRAY['owner', 'admin', 'member']::public.membership_role[]) THEN
    RAISE EXCEPTION 'internal workspace member required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.workspace w
    WHERE w.id = p_workspace_id AND w.deleted_at IS NULL AND w.kind = 'team'
  ) THEN
    RAISE EXCEPTION 'circles require a team workspace' USING ERRCODE = '22023';
  END IF;
  IF length(v_name) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'circle name must be 1 to 80 characters' USING ERRCODE = '22023';
  END IF;
  IF p_visibility NOT IN ('open', 'closed') THEN
    RAISE EXCEPTION 'visibility must be open or closed' USING ERRCODE = '22023';
  END IF;
  IF v_desc IS NOT NULL AND length(v_desc) > 280 THEN
    RAISE EXCEPTION 'description max 280 characters' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.workspace_circle (workspace_id, name, visibility, description, created_by)
  VALUES (p_workspace_id, v_name, p_visibility, v_desc, v_caller)
  RETURNING * INTO v_circle;

  INSERT INTO public.workspace_circle_member (circle_id, workspace_id, user_id, added_by)
  VALUES (v_circle.id, p_workspace_id, v_caller, v_caller)
  ON CONFLICT DO NOTHING;

  IF p_member_ids IS NOT NULL THEN
    FOREACH v_uid IN ARRAY p_member_ids LOOP
      IF v_uid IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.membership m
        WHERE m.level = 'workspace' AND m.workspace_id = p_workspace_id
          AND m.user_id = v_uid AND m.accepted_at IS NOT NULL
      ) THEN
        INSERT INTO public.workspace_circle_member (circle_id, workspace_id, user_id, added_by)
        VALUES (v_circle.id, p_workspace_id, v_uid, v_caller)
        ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  RETURN v_circle;
END;
$function$;

-- `thread_audience`: solo `guest` es externo (sin `finance`).
CREATE OR REPLACE FUNCTION public.thread_audience(
  p_anchor_kind text,
  p_anchor_id uuid,
  p_facet_id uuid DEFAULT NULL::uuid
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_ws     uuid;
  v_people jsonb;
  v_reason jsonb;
  v_circle public.workspace_circle;
BEGIN
  IF v_caller IS NULL OR p_anchor_kind IS NULL
     OR p_anchor_kind NOT IN ('bolo', 'conversation', 'project', 'workspace', 'circle') THEN
    RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
  END IF;

  IF p_anchor_kind = 'conversation' THEN
    IF p_facet_id IS NOT NULL OR NOT private.can_read_conversation(p_anchor_id, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    SELECT c.workspace_id INTO v_ws FROM public.conversation c WHERE c.id = p_anchor_id;
    v_reason := jsonb_build_object('kind', 'conversation');
  ELSIF p_anchor_kind = 'bolo' THEN
    IF NOT private.can_read_container_thread('bolo', p_anchor_id, p_facet_id, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_ws := private.thread_container_workspace('bolo', p_anchor_id);
    v_reason := CASE
      WHEN p_facet_id IS NULL THEN jsonb_build_object('kind', 'container', 'level', 'bolo')
      ELSE (
        SELECT jsonb_build_object(
          'kind', 'facet', 'facet_id', f.id, 'facet_key', f.key,
          'label', coalesce(s.label, f.label),
          'labels', f.labels || coalesce(s.labels, '{}'::jsonb))
        FROM public.facet f
        LEFT JOIN public.workspace_facet_setting s ON s.workspace_id = v_ws AND s.facet_id = f.id
        WHERE f.id = p_facet_id)
    END;
  ELSIF p_anchor_kind = 'project' THEN
    IF p_facet_id IS NOT NULL OR NOT private.can_read_container_thread('project', p_anchor_id, NULL, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_ws := private.thread_container_workspace('project', p_anchor_id);
    v_reason := jsonb_build_object('kind', 'container', 'level', 'project');
  ELSIF p_anchor_kind = 'workspace' THEN
    IF p_facet_id IS NOT NULL
       OR NOT private.model_has_workspace_role(p_anchor_id, v_caller, ARRAY['owner', 'admin', 'member', 'viewer']::public.membership_role[]) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_ws := p_anchor_id;
    v_reason := jsonb_build_object('kind', 'container', 'level', 'workspace');
  ELSIF p_anchor_kind = 'circle' THEN
    IF p_facet_id IS NOT NULL OR NOT private.can_read_circle(p_anchor_id, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_circle FROM public.workspace_circle WHERE id = p_anchor_id;
    v_ws := v_circle.workspace_id;
    v_reason := jsonb_build_object(
      'kind', 'circle',
      'visibility', v_circle.visibility,
      'name', v_circle.name,
      'external_ids', coalesce((
        SELECT jsonb_agg(cm.user_id ORDER BY cm.user_id)
        FROM public.workspace_circle_member cm
        JOIN public.membership wm
          ON wm.level = 'workspace' AND wm.workspace_id = v_circle.workspace_id
         AND wm.user_id = cm.user_id AND wm.accepted_at IS NOT NULL
        WHERE cm.circle_id = v_circle.id AND wm.workspace_role = 'guest'
      ), '[]'::jsonb)
    );
  END IF;

  WITH perf AS (
    SELECT p.id, p.project_id
    FROM public.performance p
    WHERE p_anchor_kind = 'bolo' AND p.bolo_id = p_anchor_id AND p.deleted_at IS NULL
  ),
  cast_people AS (
    SELECT cm.person_id
    FROM perf
    JOIN public.cast_member cm ON cm.project_id = perf.project_id AND cm.deleted_at IS NULL
    WHERE NOT EXISTS (
      SELECT 1 FROM public.cast_override co
      WHERE co.performance_id = perf.id AND co.deleted_at IS NULL AND co.replaces_person_id = cm.person_id)
    UNION
    SELECT co.person_id
    FROM perf
    JOIN public.cast_override co ON co.performance_id = perf.id AND co.deleted_at IS NULL
  ),
  crew_people AS (
    SELECT ca.person_id
    FROM perf
    JOIN public.crew_assignment ca ON ca.performance_id = perf.id AND ca.deleted_at IS NULL
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
                              'user_id', x.user_id, 'name', x.name, 'person_id', x.person_id,
                              'roles', to_jsonb(array_remove(ARRAY[
                                CASE WHEN x.person_id IN (SELECT person_id FROM cast_people) THEN 'cast' END,
                                CASE WHEN x.person_id IN (SELECT person_id FROM crew_people) THEN 'crew' END
                              ], NULL)))
                            ORDER BY x.name NULLS LAST, x.user_id), '[]'::jsonb)
  INTO v_people
  FROM (
    SELECT m.user_id, up.full_name AS name, up.person_id
    FROM public.membership m
    LEFT JOIN public.user_profile up ON up.user_id = m.user_id
    WHERE m.level = 'workspace'
      AND m.workspace_id = v_ws
      AND m.accepted_at IS NOT NULL
      AND CASE p_anchor_kind
            WHEN 'conversation' THEN private.can_read_conversation(p_anchor_id, m.user_id)
            WHEN 'bolo' THEN private.can_read_container_thread('bolo', p_anchor_id, p_facet_id, m.user_id)
            WHEN 'project' THEN private.can_read_container_thread('project', p_anchor_id, NULL, m.user_id)
            WHEN 'workspace' THEN m.workspace_role IN ('owner', 'admin', 'member', 'viewer')
            WHEN 'circle' THEN private.can_read_circle(p_anchor_id, m.user_id)
          END
  ) x;

  RETURN jsonb_build_object(
    'count', jsonb_array_length(v_people),
    'reason', v_reason,
    'people', v_people
  );
END;
$function$;

-- `list_workspace_rooms`: solo espacios `team` (nunca el espacio personal solo).
CREATE OR REPLACE FUNCTION public.list_workspace_rooms(
  p_workspace_ids uuid[] DEFAULT NULL,
  p_project_ids uuid[] DEFAULT NULL
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_all    boolean := coalesce(cardinality(p_workspace_ids), 0) = 0
                  AND coalesce(cardinality(p_project_ids), 0) = 0;
  v_out    jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  WITH my_ws AS (
    SELECT m.workspace_id, m.workspace_role, w.name AS workspace_name, w.slug AS workspace_slug
    FROM public.membership m
    JOIN public.workspace w
      ON w.id = m.workspace_id AND w.deleted_at IS NULL AND w.kind = 'team'
    WHERE m.level = 'workspace'
      AND m.user_id = v_caller
      AND m.accepted_at IS NOT NULL
      AND (v_all OR m.workspace_id = ANY (coalesce(p_workspace_ids, '{}'::uuid[]))
           OR EXISTS (
             SELECT 1 FROM public.project p
             WHERE p.workspace_id = m.workspace_id AND p.id = ANY (coalesce(p_project_ids, '{}'::uuid[]))
           ))
  ),
  raw_rooms AS (
    SELECT
      'workspace'::text AS anchor_kind,
      mw.workspace_id AS anchor_id,
      mw.workspace_id,
      mw.workspace_slug,
      mw.workspace_name,
      NULL::uuid AS project_id,
      mw.workspace_name AS title,
      'open'::text AS visibility,
      false AS has_external,
      (SELECT count(*)::int FROM public.membership m2
       WHERE m2.level = 'workspace' AND m2.workspace_id = mw.workspace_id
         AND m2.accepted_at IS NOT NULL
         AND m2.workspace_role IN ('owner', 'admin', 'member', 'viewer')) AS member_count,
      t.id AS thread_id,
      t.last_message_at,
      1 AS sort_group
    FROM my_ws mw
    LEFT JOIN public.thread t
      ON t.workspace_id = mw.workspace_id AND t.workspace_general = true AND t.facet_id IS NULL
    WHERE mw.workspace_role IN ('owner', 'admin', 'member', 'viewer')

    UNION ALL

    SELECT
      'circle'::text AS anchor_kind,
      c.id AS anchor_id,
      c.workspace_id,
      mw.workspace_slug,
      mw.workspace_name,
      NULL::uuid AS project_id,
      c.name AS title,
      c.visibility,
      EXISTS (
        SELECT 1 FROM public.workspace_circle_member cm
        JOIN public.membership m2
          ON m2.level = 'workspace' AND m2.workspace_id = c.workspace_id
         AND m2.user_id = cm.user_id AND m2.accepted_at IS NOT NULL
        WHERE cm.circle_id = c.id AND m2.workspace_role = 'guest'
      ) AS has_external,
      CASE WHEN c.visibility = 'closed' THEN
        (SELECT count(*)::int FROM public.workspace_circle_member cm WHERE cm.circle_id = c.id)
      ELSE
        (SELECT count(*)::int FROM public.membership m2
         WHERE m2.level = 'workspace' AND m2.workspace_id = c.workspace_id
           AND m2.accepted_at IS NOT NULL
           AND m2.workspace_role IN ('owner', 'admin', 'member', 'viewer'))
      END AS member_count,
      t.id AS thread_id,
      t.last_message_at,
      2 AS sort_group
    FROM public.workspace_circle c
    JOIN my_ws mw ON mw.workspace_id = c.workspace_id
    LEFT JOIN public.thread t ON t.circle_id = c.id AND t.facet_id IS NULL
    WHERE c.archived_at IS NULL
      AND private.can_read_circle(c.id, v_caller)

    UNION ALL

    SELECT
      'project'::text AS anchor_kind,
      p.id AS anchor_id,
      p.workspace_id,
      mw.workspace_slug,
      mw.workspace_name,
      p.id AS project_id,
      p.name AS title,
      'open'::text AS visibility,
      false AS has_external,
      (SELECT count(*)::int FROM public.membership m2
       WHERE m2.level = 'workspace' AND m2.workspace_id = p.workspace_id
         AND m2.accepted_at IS NOT NULL
         AND private.can_read_container_thread('project', p.id, NULL, m2.user_id)) AS member_count,
      t.id AS thread_id,
      t.last_message_at,
      3 AS sort_group
    FROM public.project p
    JOIN my_ws mw ON mw.workspace_id = p.workspace_id
    LEFT JOIN public.thread t ON t.project_id = p.id AND t.facet_id IS NULL
    WHERE p.deleted_at IS NULL
      AND p.status <> 'archived'
      AND mw.workspace_role IN ('owner', 'admin', 'member', 'viewer')
      AND (v_all OR p.workspace_id = ANY (coalesce(p_workspace_ids, '{}'::uuid[]))
           OR p.id = ANY (coalesce(p_project_ids, '{}'::uuid[])))
      AND private.can_read_container_thread('project', p.id, NULL, v_caller)
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'anchor_kind', r.anchor_kind,
    'anchor_id', r.anchor_id,
    'workspace_id', r.workspace_id,
    'workspace_slug', r.workspace_slug,
    'workspace_name', r.workspace_name,
    'project_id', r.project_id,
    'title', r.title,
    'visibility', r.visibility,
    'has_external', r.has_external,
    'member_count', r.member_count,
    'thread_id', r.thread_id,
    'message_count', coalesce(cnt.total, 0),
    'unread_count', coalesce(cnt.unread, 0),
    'last_message_at', r.last_message_at,
    'last_message', CASE WHEN lm.id IS NULL THEN NULL ELSE jsonb_build_object(
      'author_id', lm.author_id,
      'body', left(lm.body, 220),
      'created_at', lm.created_at
    ) END
  ) ORDER BY r.sort_group, (coalesce(cnt.unread, 0) > 0) DESC, r.last_message_at DESC NULLS LAST, r.title), '[]'::jsonb)
  INTO v_out
  FROM raw_rooms r
  LEFT JOIN public.thread_read tr ON tr.thread_id = r.thread_id AND tr.user_id = v_caller
  LEFT JOIN LATERAL (
    SELECT count(*)::int AS total,
           count(*) FILTER (
             WHERE msg.author_id IS DISTINCT FROM v_caller
               AND (tr.last_read_at IS NULL OR msg.created_at > tr.last_read_at)
           )::int AS unread
    FROM public.message msg
    WHERE msg.thread_id = r.thread_id AND msg.deleted_at IS NULL
  ) cnt ON r.thread_id IS NOT NULL
  LEFT JOIN LATERAL (
    SELECT msg.id, msg.author_id, msg.body, msg.created_at
    FROM public.message msg
    WHERE msg.thread_id = r.thread_id AND msg.deleted_at IS NULL
    ORDER BY msg.created_at DESC, msg.id DESC
    LIMIT 1
  ) lm ON r.thread_id IS NOT NULL;

  RETURN v_out;
END;
$function$;

-- Resumen de miembros: incluir también `workspace_audience` junto a `workspace_diners`.
CREATE OR REPLACE FUNCTION public.list_workspace_member_overview(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_out    jsonb;
BEGIN
  IF v_caller IS NULL OR NOT public.is_workspace_admin(p_workspace_id) THEN
    RAISE EXCEPTION 'workspace admin required' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'membership_id', m.id,
    'user_id', m.user_id,
    'workspace_role', m.workspace_role,
    'workspace_diners', (
      SELECT mf.verb FROM public.membership_facet mf
      JOIN public.facet f ON f.id = mf.facet_id
      WHERE mf.membership_id = m.id AND f.workspace_id IS NULL AND f.key = 'diners'
      LIMIT 1
    ),
    'workspace_audience', (
      SELECT mf.verb FROM public.membership_facet mf
      JOIN public.facet f ON f.id = mf.facet_id
      WHERE mf.membership_id = m.id AND f.workspace_id IS NULL AND f.key = 'audience'
      LIMIT 1
    ),
    'projects', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'initials', p.initials, 'accent', p.accent, 'preset', pm.preset
      ) ORDER BY p.name)
      FROM public.membership pm
      JOIN public.project p ON p.id = pm.project_id AND p.deleted_at IS NULL
      WHERE pm.level = 'project' AND pm.workspace_id = p_workspace_id
        AND pm.user_id = m.user_id AND pm.accepted_at IS NOT NULL
    ), '[]'::jsonb),
    'circles', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'visibility', c.visibility
      ) ORDER BY c.name)
      FROM public.workspace_circle_member cm
      JOIN public.workspace_circle c ON c.id = cm.circle_id AND c.archived_at IS NULL
      WHERE cm.workspace_id = p_workspace_id
        AND cm.user_id = m.user_id
        AND private.can_read_circle(c.id, v_caller)
    ), '[]'::jsonb)
  ) ORDER BY m.created_at), '[]'::jsonb)
  INTO v_out
  FROM public.membership m
  WHERE m.level = 'workspace'
    AND m.workspace_id = p_workspace_id
    AND m.accepted_at IS NOT NULL;

  RETURN v_out;
END;
$function$;

-- ============================================================================
-- 4 · RETIRAR FUNCIÓN HUÉRFANA `set_workspace_kind`
-- ============================================================================

DROP FUNCTION IF EXISTS public.set_workspace_kind(uuid, public.workspace_kind);
