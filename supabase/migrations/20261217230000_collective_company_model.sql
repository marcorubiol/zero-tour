-- ADR-351 · Compañía colectiva real (P1 Gobierno compartido, P2 Administración
-- externa, P3 Salas de equipo y círculos con privacidad real, P4 Espacio
-- personal + disponibilidad cruzada ciega, P5 Paquete Técnica y resumen de
-- acceso).
--
-- ADITIVA según `_tasks.md § 34`: añade tablas (`workspace_circle`,
-- `workspace_circle_member`), columnas con defecto (`thread.circle_id`,
-- `thread.workspace_general`, `membership.share_cross_workspace_busy`), un
-- paquete (`tecnica`) y RPCs nuevas; preserva la firma exacta de toda función
-- redefinida (sin sobrecargas).
--
-- Rollback:
--   DROP FUNCTION IF EXISTS public.leave_workspace(uuid);
--   DROP FUNCTION IF EXISTS public.set_workspace_issuer_fiscal(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.set_workspace_kind(uuid, public.workspace_kind);
--   DROP FUNCTION IF EXISTS public.set_my_cross_workspace_busy(uuid, boolean);
--   DROP FUNCTION IF EXISTS public.get_cross_workspace_busy_in_window(date, date, uuid[]);
--   DROP FUNCTION IF EXISTS public.create_workspace_circle(uuid, text, text, uuid[], text);
--   DROP FUNCTION IF EXISTS public.update_workspace_circle(uuid, text, text, boolean);
--   DROP FUNCTION IF EXISTS public.set_workspace_circle_members(uuid, uuid[]);
--   DROP FUNCTION IF EXISTS public.list_workspace_rooms(uuid[], uuid[]);
--   DROP FUNCTION IF EXISTS public.room_thread(text, uuid);
--   DROP FUNCTION IF EXISTS public.list_workspace_member_overview(uuid);
--   DROP FUNCTION IF EXISTS private.model_is_workspace_finance(uuid, uuid);
--   DROP FUNCTION IF EXISTS private.model_can_read_workspace_level_money(uuid, uuid);
--   DROP FUNCTION IF EXISTS private.can_read_circle(uuid, uuid);
--   DROP FUNCTION IF EXISTS private.thread_readable_v2(uuid, uuid, uuid, uuid, uuid, boolean, uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS private.thread_readable_by_caller_v2(uuid, uuid, uuid, uuid, uuid, boolean, uuid, uuid);
--   DELETE FROM public.access_preset WHERE key = 'tecnica';
--   ALTER TABLE public.thread DROP COLUMN IF EXISTS circle_id, DROP COLUMN IF EXISTS workspace_general;
--   ALTER TABLE public.membership DROP COLUMN IF EXISTS share_cross_workspace_busy;
--   DROP TABLE IF EXISTS public.workspace_circle_member, public.workspace_circle;
--   (y restaurar las definiciones previas de las funciones y políticas redefinidas).

-- ============================================================================
-- P1 · GOBIERNO COMPARTIDO (múltiples responsables sin dueño único)
-- ============================================================================

-- Permite que un `owner` nombre co-responsables (`owner`) o baje a un `owner`
-- (incluido a sí mismo) siempre que quede al menos otro `owner` aceptado en el
-- espacio. Un `admin` no-owner sigue sin poder tocar a un `owner`.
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

-- Baja voluntaria de un espacio: cualquier miembro puede salir; si es `owner`,
-- debe quedar al menos otro `owner` aceptado.
CREATE OR REPLACE FUNCTION public.leave_workspace(p_workspace_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller      uuid := (SELECT public.current_user_id());
  v_target      public.membership%ROWTYPE;
  v_owner_count integer;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_target
  FROM public.membership
  WHERE level = 'workspace'
    AND workspace_id = p_workspace_id
    AND user_id = v_caller
    AND accepted_at IS NOT NULL;

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;

  IF v_target.workspace_role = 'owner' THEN
    SELECT count(*) INTO v_owner_count
    FROM public.membership
    WHERE level = 'workspace'
      AND workspace_id = p_workspace_id
      AND workspace_role = 'owner'
      AND accepted_at IS NOT NULL;
    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION 'the last owner cannot leave the workspace' USING ERRCODE = '42501';
    END IF;
  END IF;

  DELETE FROM public.membership
  WHERE workspace_id = p_workspace_id AND user_id = v_caller;
END;
$function$;

REVOKE ALL ON FUNCTION public.leave_workspace(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_workspace(uuid) TO authenticated;

-- ============================================================================
-- P2 · ADMINISTRACIÓN EXTERNA (`finance` + `diners` en espacio + fiscal emisor)
-- ============================================================================

-- ¿Tiene esta persona control económico a nivel espacio (owner/admin, rol
-- `finance` o faceta `diners:edit` en el espacio)?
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
        w.workspace_role IN ('owner', 'admin', 'finance')
        OR (
          w.workspace_role <> 'guest'
          AND EXISTS (
            SELECT 1
            FROM public.membership_facet mf
            JOIN public.facet f ON f.id = mf.facet_id
            WHERE mf.membership_id = w.id
              AND f.workspace_id IS NULL
              AND f.key = 'diners'
              AND mf.verb = 'edit'
          )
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
        w.workspace_role IN ('owner', 'admin', 'finance')
        OR (
          w.workspace_role <> 'guest'
          AND EXISTS (
            SELECT 1
            FROM public.membership_facet mf
            JOIN public.facet f ON f.id = mf.facet_id
            WHERE mf.membership_id = w.id
              AND f.workspace_id IS NULL
              AND f.key = 'diners'
          )
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION private.model_is_workspace_finance(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.model_can_read_workspace_level_money(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.model_is_workspace_finance(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.model_can_read_workspace_level_money(uuid, uuid) TO authenticated;

-- `model_has_facet`: `finance` obtiene `diners` (view y edit) en todos los
-- proyectos presentes y futuros del espacio, y ninguna otra faceta.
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
        OR (w.workspace_role = 'finance' AND p_facet = 'diners')
        OR (w.workspace_role NOT IN ('guest', 'finance') AND EXISTS (
          SELECT 1
          FROM public.facet f
          JOIN public.membership m
            ON m.user_id = p_user_id
           AND m.accepted_at IS NOT NULL
           AND ((m.level = 'project' AND m.project_id = p.id)
             OR (m.level = 'workspace' AND m.workspace_id = p.workspace_id))
          JOIN public.membership_facet mf ON mf.membership_id = m.id AND mf.facet_id = f.id
          JOIN public.facet_level fl ON fl.facet_id = f.id AND fl.level = m.level
          WHERE f.key = p_facet
            AND (f.workspace_id IS NULL OR f.workspace_id = p.workspace_id)
            AND (mf.verb = 'edit' OR mf.verb = p_verb)
        ))
      )
  );
$function$;

-- `model_has_permission`: `finance` jamás recibe `read:performance`,
-- `edit:performance` ni `edit:project_meta`, aunque existiera una fila de
-- proyecto heredada antes de pasar a `finance`.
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
            OR (w.workspace_role <> 'finance' AND EXISTS (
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
            ))
          )
      )
    ELSE private.unknown_permission(p_perm)
  END;
$function$;

CREATE OR REPLACE FUNCTION private.model_can_read_workspace_money(
  p_workspace_id uuid,
  p_user_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_workspace_id IS NOT NULL AND (
    private.model_can_read_workspace_level_money(p_workspace_id, p_user_id)
    OR EXISTS (
      SELECT 1 FROM public.project p
      WHERE p.workspace_id = p_workspace_id
        AND p.deleted_at IS NULL
        AND private.model_has_facet(p.id, 'diners', 'view', p_user_id)
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_edit_workspace_money(p_workspace_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_workspace_id IS NOT NULL
    AND (
      private.model_is_workspace_finance(p_workspace_id, (SELECT public.current_user_id()))
      OR (
        public.is_workspace_internal_member(p_workspace_id)
        AND EXISTS (
          SELECT 1 FROM public.project p
          WHERE p.workspace_id = p_workspace_id
            AND p.deleted_at IS NULL
            AND public.has_permission(p.id, 'edit:money')
        )
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.money_access_any()
 RETURNS boolean
 LANGUAGE sql
 STABLE PARALLEL SAFE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.membership m
    WHERE m.level = 'workspace'
      AND m.user_id = (SELECT public.current_user_id())
      AND m.accepted_at IS NOT NULL
      AND (
        private.model_can_read_workspace_level_money(m.workspace_id, (SELECT public.current_user_id()))
        OR EXISTS (
          SELECT 1
          FROM public.project p
          WHERE p.workspace_id = m.workspace_id
            AND p.deleted_at IS NULL
            AND private.model_has_permission(p.id, 'read:money', (SELECT public.current_user_id()))
        )
      )
  );
$function$;

-- Desbloquear `diners` a nivel espacio en `set_membership_facet` (junto a
-- `audience`); `converses` sigue esperando decisión (0A000).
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
  IF v_m.level = 'workspace' AND v_m.workspace_role = 'guest' THEN
    RAISE EXCEPTION 'a guest does not hold workspace facets' USING ERRCODE = '42501';
  END IF;

  IF v_m.level <> 'workspace' THEN
    SELECT c.id INTO v_project
    FROM private.container_chain(v_m.level, private.membership_container_id(v_m)) c
    WHERE c.level = 'project';
    SELECT f.key INTO v_key FROM public.facet f WHERE f.id = p_facet_id;
    IF private.model_has_workspace_role(v_m.workspace_id, v_caller, ARRAY['guest', 'finance']::public.membership_role[]) THEN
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

-- Invitaciones: `finance` no lleva proyecto (cubre todos los espectáculos en Cuentas).
CREATE OR REPLACE FUNCTION public.create_workspace_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role public.membership_role DEFAULT 'guest'::public.membership_role,
  p_project_id uuid DEFAULT NULL::uuid,
  p_project_role_code text DEFAULT NULL::text,
  p_expires_days integer DEFAULT 7,
  p_project_preset text DEFAULT NULL::text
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
  IF p_expires_days < 1 OR p_expires_days > 30 THEN
    RAISE EXCEPTION 'expiry must be between 1 and 30 days' USING ERRCODE = '22023';
  END IF;
  IF p_role = 'finance' AND (p_project_id IS NOT NULL OR p_project_role_code IS NOT NULL OR p_project_preset IS NOT NULL) THEN
    RAISE EXCEPTION 'finance role spans workspace books and takes no project' USING ERRCODE = '22023';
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
    workspace_id, email, role, project_id, project_role_code, project_preset, token_hash,
    invited_by, expires_at
  ) VALUES (
    p_workspace_id, v_email, p_role, p_project_id, p_project_role_code,
    CASE WHEN p_project_id IS NOT NULL THEN coalesce(p_project_preset, 'minim') END,
    encode(digest(v_token, 'sha256'), 'hex'), v_caller,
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

-- Datos fiscales del emisor: `finance` también puede crear/editar/retirar la
-- identidad fiscal emisora del espacio y apuntar `workspace.fiscal_identity_id`
-- sin poder cambiar nombre, slug ni otros ajustes del espacio.
ALTER POLICY fiscal_identity_insert ON public.fiscal_identity
  WITH CHECK (
    (workspace_id IS NOT NULL AND private.model_is_workspace_finance(workspace_id, (SELECT public.current_user_id())))
    OR (account_id IS NOT NULL AND public.is_account_admin(account_id))
  );

ALTER POLICY fiscal_identity_update ON public.fiscal_identity
  USING (
    deleted_at IS NULL AND (
      (workspace_id IS NOT NULL AND private.model_is_workspace_finance(workspace_id, (SELECT public.current_user_id())))
      OR (account_id IS NOT NULL AND public.is_account_admin(account_id))
    )
  )
  WITH CHECK (
    (workspace_id IS NOT NULL AND private.model_is_workspace_finance(workspace_id, (SELECT public.current_user_id())))
    OR (account_id IS NOT NULL AND public.is_account_admin(account_id))
  );

CREATE OR REPLACE FUNCTION public.set_workspace_issuer_fiscal(
  p_workspace_id uuid,
  p_fiscal_identity_id uuid
) RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := (SELECT public.current_user_id());
BEGIN
  IF v_caller IS NULL OR NOT private.model_is_workspace_finance(p_workspace_id, v_caller) THEN
    RAISE EXCEPTION 'workspace finance permission required' USING ERRCODE = '42501';
  END IF;

  IF p_fiscal_identity_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = p_fiscal_identity_id
      AND fi.workspace_id = p_workspace_id
      AND fi.kind = 'issuer'
      AND fi.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'issuer fiscal identity does not belong to this workspace' USING ERRCODE = '22023';
  END IF;

  UPDATE public.workspace
  SET fiscal_identity_id = p_fiscal_identity_id,
      updated_at = now()
  WHERE id = p_workspace_id AND deleted_at IS NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_workspace_issuer_fiscal(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_workspace_issuer_fiscal(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.retire_fiscal_identity(p_fiscal_identity_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_fi     public.fiscal_identity;
  v_ok     boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_fi
  FROM public.fiscal_identity
  WHERE id = p_fiscal_identity_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_fi.id IS NULL THEN
    RAISE EXCEPTION 'fiscal identity not found' USING ERRCODE = '42501';
  END IF;

  IF v_fi.workspace_id IS NOT NULL THEN
    IF v_fi.kind = 'receiver' THEN
      v_ok := public.can_edit_workspace_money(v_fi.workspace_id);
    ELSE
      v_ok := private.model_is_workspace_finance(v_fi.workspace_id, v_caller);
    END IF;
  ELSIF v_fi.account_id IS NOT NULL THEN
    v_ok := public.is_account_admin(v_fi.account_id);
  END IF;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'fiscal identity not found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.fiscal_identity SET deleted_at = now() WHERE id = v_fi.id;
  UPDATE public.workspace_organization SET fiscal_identity_id = NULL WHERE fiscal_identity_id = v_fi.id;
  UPDATE public.workspace SET fiscal_identity_id = NULL WHERE fiscal_identity_id = v_fi.id;
  UPDATE public.account SET default_fiscal_identity_id = NULL WHERE default_fiscal_identity_id = v_fi.id;
END;
$function$;

-- Facturas, líneas, impuestos y pagos generales (`project_id IS NULL`):
-- accesibles a quien tiene finanzas a nivel espacio (`finance` / `diners` de espacio).
ALTER POLICY invoice_select ON public.invoice
  USING (
    deleted_at IS NULL AND (
      (project_id IS NOT NULL AND public.has_permission(project_id, 'read:money'))
      OR (project_id IS NULL AND private.model_can_read_workspace_level_money(workspace_id, (SELECT public.current_user_id())))
    )
  );

ALTER POLICY invoice_update ON public.invoice
  USING (
    deleted_at IS NULL AND (
      (project_id IS NOT NULL AND public.has_permission(project_id, 'edit:money'))
      OR (project_id IS NULL AND private.model_is_workspace_finance(workspace_id, (SELECT public.current_user_id())))
    )
  );

ALTER POLICY invoice_line_select ON public.invoice_line
  USING (
    EXISTS (
      SELECT 1 FROM public.invoice i
      WHERE i.id = invoice_line.invoice_id
        AND i.deleted_at IS NULL
        AND (
          (i.project_id IS NOT NULL AND public.has_permission(i.project_id, 'read:money'))
          OR (i.project_id IS NULL AND private.model_can_read_workspace_level_money(i.workspace_id, (SELECT public.current_user_id())))
        )
    )
  );

ALTER POLICY invoice_tax_line_select ON public.invoice_tax_line
  USING (
    EXISTS (
      SELECT 1 FROM public.invoice i
      WHERE i.id = invoice_tax_line.invoice_id
        AND i.deleted_at IS NULL
        AND (
          (i.project_id IS NOT NULL AND public.has_permission(i.project_id, 'read:money'))
          OR (i.project_id IS NULL AND private.model_can_read_workspace_level_money(i.workspace_id, (SELECT public.current_user_id())))
        )
    )
  );

-- Pagos generales sin proyecto: `payment_select`, `payment_insert`, `payment_update`
-- ya permiten `invoice_id` y `project_id`; abrimos la rama `iv.project_id IS NULL` a finanzas de espacio.
ALTER POLICY payment_select ON public.payment
  USING (
    deleted_at IS NULL AND (
      (invoice_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.invoice iv
        WHERE iv.id = payment.invoice_id
          AND (
            (iv.project_id IS NOT NULL AND public.has_permission(iv.project_id, 'read:money'))
            OR (iv.project_id IS NULL AND private.model_can_read_workspace_level_money(iv.workspace_id, (SELECT public.current_user_id())))
          )
      ))
      OR (bolo_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.bolo b
        WHERE b.id = payment.bolo_id AND b.deleted_at IS NULL
          AND public.has_permission(b.project_id, 'read:money')
      ))
      OR (line_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.line l
        WHERE l.id = payment.line_id AND l.deleted_at IS NULL
          AND public.has_permission(l.project_id, 'read:money')
      ))
      OR (project_id IS NOT NULL AND public.has_permission(project_id, 'read:money'))
      OR (invoice_id IS NULL AND bolo_id IS NULL AND line_id IS NULL AND project_id IS NULL
          AND private.model_can_read_workspace_level_money(workspace_id, (SELECT public.current_user_id())))
    )
  );

ALTER POLICY payment_insert ON public.payment
  WITH CHECK (
    workspace_id = public.current_workspace_id()
    AND (invoice_id IS NULL OR EXISTS (
      SELECT 1 FROM public.invoice iv
      WHERE iv.id = payment.invoice_id AND iv.workspace_id = payment.workspace_id
        AND (
          (iv.project_id IS NOT NULL AND public.has_permission(iv.project_id, 'edit:money'))
          OR (iv.project_id IS NULL AND private.model_is_workspace_finance(iv.workspace_id, (SELECT public.current_user_id())))
        )
    ))
    AND (bolo_id IS NULL OR EXISTS (
      SELECT 1 FROM public.bolo b
      WHERE b.id = payment.bolo_id AND b.deleted_at IS NULL
        AND public.has_permission(b.project_id, 'edit:money')
    ))
    AND (line_id IS NULL OR EXISTS (
      SELECT 1 FROM public.line l
      WHERE l.id = payment.line_id AND l.deleted_at IS NULL
        AND public.has_permission(l.project_id, 'edit:money')
    ))
    AND (project_id IS NULL OR public.has_permission(project_id, 'edit:money'))
    AND (invoice_id IS NOT NULL OR bolo_id IS NOT NULL OR line_id IS NOT NULL OR project_id IS NOT NULL
         OR private.model_is_workspace_finance(workspace_id, (SELECT public.current_user_id())))
  );

ALTER POLICY payment_update ON public.payment
  USING (
    deleted_at IS NULL
    AND (invoice_id IS NULL OR EXISTS (
      SELECT 1 FROM public.invoice iv
      WHERE iv.id = payment.invoice_id AND iv.workspace_id = payment.workspace_id
        AND (
          (iv.project_id IS NOT NULL AND public.has_permission(iv.project_id, 'edit:money'))
          OR (iv.project_id IS NULL AND private.model_is_workspace_finance(iv.workspace_id, (SELECT public.current_user_id())))
        )
    ))
    AND (bolo_id IS NULL OR EXISTS (
      SELECT 1 FROM public.bolo b
      WHERE b.id = payment.bolo_id AND b.deleted_at IS NULL
        AND public.has_permission(b.project_id, 'edit:money')
    ))
    AND (line_id IS NULL OR EXISTS (
      SELECT 1 FROM public.line l
      WHERE l.id = payment.line_id AND l.deleted_at IS NULL
        AND public.has_permission(l.project_id, 'edit:money')
    ))
    AND (project_id IS NULL OR public.has_permission(project_id, 'edit:money'))
    AND (invoice_id IS NOT NULL OR bolo_id IS NOT NULL OR line_id IS NOT NULL OR project_id IS NOT NULL
         OR private.model_is_workspace_finance(workspace_id, (SELECT public.current_user_id())))
  );

-- Organizaciones pagadoras para `finance` (sin exponer el directorio de difusión):
-- `workspace_organization_select` añade la rama de pagadora de factura para finanzas de espacio.
ALTER POLICY workspace_organization_select ON public.workspace_organization
  USING (
    deleted_at IS NULL
    AND (
      (
        workspace_id = ANY (((SELECT private.caller_member_workspaces()))::uuid[])
        AND (
          private.organization_supported_for_caller(workspace_id, id)
          OR (
            workspace_id = ANY (((SELECT private.caller_conversation_workspaces()))::uuid[])
            AND private.organization_open_for_caller(workspace_id, id)
          )
        )
      )
      OR (
        private.model_can_read_workspace_level_money(workspace_id, (SELECT public.current_user_id()))
        AND EXISTS (
          SELECT 1 FROM public.invoice i
          WHERE i.workspace_id = workspace_organization.workspace_id
            AND i.payer_organization_id = workspace_organization.id
            AND i.deleted_at IS NULL
        )
      )
    )
  );

-- `project_select`: quien tiene finanzas de espacio lee los proyectos básicos
-- (nombre, iniciales, color) para filtrar y etiquetar Cuentas, sin obtener
-- acceso a funciones, riders, difusión ni tareas.
ALTER POLICY project_select ON public.project
  USING (
    deleted_at IS NULL AND (
      public.can_access_project(id)
      OR private.model_can_read_workspace_level_money(workspace_id, (SELECT public.current_user_id()))
    )
  );

-- RPCs de facturas y pagos generales (`project_id IS NULL`): abrir la rama de
-- espacio a `private.model_is_workspace_finance` (owner, admin, finance o
-- `diners:edit` en el espacio), preservando firma exacta.
CREATE OR REPLACE FUNCTION public.update_invoice(p_invoice_id uuid, p_patch jsonb)
 RETURNS public.invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_inv    public.invoice;
  v_status text;
  v_org    uuid;
  v_org_fi uuid;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch) <> 'object' OR p_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'empty patch' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv
  FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_inv.id IS NULL OR NOT (
    (v_inv.project_id IS NOT NULL AND public.has_permission(v_inv.project_id, 'edit:money'))
    OR (v_inv.project_id IS NULL AND private.model_is_workspace_finance(v_inv.workspace_id, v_caller))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;

  IF p_patch ? 'number' THEN
    RAISE EXCEPTION 'invoice numbers are assigned by issue_invoice(), not by hand'
      USING ERRCODE = '42501';
  END IF;

  IF private.invoice_is_final(v_inv.doc_type, v_inv.status, v_inv.number)
     AND (p_patch - 'expected_on') <> '{}'::jsonb THEN
    RAISE EXCEPTION 'an issued invoice cannot be edited: correct it with a rectificativa'
      USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  IF p_patch ? 'status' THEN
    v_status := p_patch->>'status';
    IF v_status = 'issued' THEN
      RAISE EXCEPTION 'issue an invoice through issue_invoice() so it gets a real correlative and frozen snapshots'
        USING ERRCODE = '42501';
    END IF;
    IF v_status = 'paid' THEN
      RAISE EXCEPTION 'paid is derived from payments, not set directly' USING ERRCODE = '42501';
    END IF;
    IF v_status NOT IN ('draft', 'cancelled') THEN
      RAISE EXCEPTION 'status must be draft or cancelled' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_patch ? 'payer_organization_id' THEN
    IF v_inv.status <> 'draft' THEN
      RAISE EXCEPTION 'the payer can only change on a draft' USING ERRCODE = '22023';
    END IF;
    v_org := nullif(p_patch->>'payer_organization_id', '')::uuid;
    IF v_org IS NOT NULL THEN
      SELECT o.id, fi.id INTO v_org, v_org_fi
      FROM public.workspace_organization o
      LEFT JOIN public.fiscal_identity fi
        ON fi.id = o.fiscal_identity_id
       AND fi.workspace_id = o.workspace_id
       AND fi.kind = 'receiver'
       AND fi.deleted_at IS NULL
      WHERE o.id = v_org
        AND o.workspace_id = v_inv.workspace_id
        AND o.deleted_at IS NULL;
      IF v_org IS NULL THEN
        RAISE EXCEPTION 'payer organization is not in the invoice workspace' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  UPDATE public.invoice SET
    status = CASE WHEN p_patch ? 'status'
      THEN (p_patch->>'status')::public.invoice_status ELSE status END,
    due_on = CASE WHEN p_patch ? 'due_on'
      THEN nullif(p_patch->>'due_on', '')::date ELSE due_on END,
    expected_on = CASE WHEN p_patch ? 'expected_on'
      THEN nullif(p_patch->>'expected_on', '')::date ELSE expected_on END,
    payment_condition = CASE WHEN p_patch ? 'payment_condition'
      THEN nullif(btrim(coalesce(p_patch->>'payment_condition', '')), '') ELSE payment_condition END,
    payer_organization_id = CASE WHEN p_patch ? 'payer_organization_id'
      THEN v_org ELSE payer_organization_id END,
    payer_fiscal_identity_id = CASE WHEN p_patch ? 'payer_organization_id'
      THEN v_org_fi ELSE payer_fiscal_identity_id END,
    notes = CASE WHEN p_patch ? 'notes'
      THEN nullif(btrim(coalesce(p_patch->>'notes', '')), '') ELSE notes END
  WHERE id = v_inv.id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$function$;

CREATE OR REPLACE FUNCTION public.issue_invoice(p_invoice_id uuid)
 RETURNS public.invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller      uuid := public.current_user_id();
  v_inv         public.invoice;
  v_orig        public.invoice;
  v_ws          public.workspace;
  v_issuer_id   uuid;
  v_payer_id    uuid;
  v_issuer_snap jsonb;
  v_payer_snap  jsonb;
  v_year        integer;
  v_number      text;
  v_missing     text[];
  v_operation   date;
  v_today       date;
  v_st_sub      numeric;
  v_st_snap     jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_inv.id IS NULL OR NOT (
    (v_inv.project_id IS NOT NULL AND public.has_permission(v_inv.project_id, 'edit:money'))
    OR (v_inv.project_id IS NULL AND private.model_is_workspace_finance(v_inv.workspace_id, v_caller))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;

  IF v_inv.status <> 'draft' THEN
    RAISE EXCEPTION 'only a draft invoice can be issued' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_ws FROM public.workspace WHERE id = v_inv.workspace_id;
  v_today := (now() AT TIME ZONE coalesce(nullif(v_ws.timezone, ''), 'Europe/Madrid'))::date;

  v_issuer_id := coalesce(
    v_ws.fiscal_identity_id,
    (SELECT a.default_fiscal_identity_id FROM public.account a WHERE a.id = v_ws.account_id)
  );
  v_payer_id := v_inv.payer_fiscal_identity_id;

  IF v_issuer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = v_issuer_id AND fi.kind = 'issuer' AND fi.deleted_at IS NULL
      AND (fi.workspace_id = v_inv.workspace_id OR fi.account_id = v_ws.account_id)
  ) THEN
    v_issuer_id := NULL;
  END IF;
  IF v_payer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = v_payer_id AND fi.kind = 'receiver' AND fi.deleted_at IS NULL
      AND fi.workspace_id = v_inv.workspace_id
  ) THEN
    v_payer_id := NULL;
  END IF;

  v_issuer_snap := CASE WHEN v_issuer_id IS NOT NULL
    THEN public.fiscal_identity_snapshot(v_issuer_id) ELSE NULL END;
  v_payer_snap := CASE WHEN v_payer_id IS NOT NULL
    THEN public.fiscal_identity_snapshot(v_payer_id) ELSE NULL END;

  IF v_inv.doc_type IN ('factura', 'rectificativa') THEN
    IF v_issuer_snap IS NULL THEN
      RAISE EXCEPTION 'set a valid issuer fiscal identity before issuing a factura' USING ERRCODE = '22023';
    END IF;
    IF v_payer_snap IS NULL THEN
      RAISE EXCEPTION 'a factura requires a valid receiver fiscal identity' USING ERRCODE = '22023';
    END IF;
    v_missing := private.fiscal_snapshot_missing(v_issuer_snap);
    IF cardinality(v_missing) > 0 THEN
      RAISE EXCEPTION 'the issuer fiscal data is incomplete: %', array_to_string(v_missing, ', ')
        USING ERRCODE = '22023', HINT = 'issuer_incomplete';
    END IF;
    v_missing := private.fiscal_snapshot_missing(v_payer_snap);
    IF cardinality(v_missing) > 0 THEN
      RAISE EXCEPTION 'the payer fiscal data is incomplete: %', array_to_string(v_missing, ', ')
        USING ERRCODE = '22023', HINT = 'payer_incomplete';
    END IF;
  END IF;

  IF v_inv.doc_type = 'rectificativa' THEN
    SELECT * INTO v_orig FROM public.invoice
    WHERE id = v_inv.rectifies_invoice_id AND deleted_at IS NULL;
    IF v_orig.id IS NULL OR v_orig.status NOT IN ('issued', 'paid') THEN
      RAISE EXCEPTION 'the invoice to rectify is not an issued invoice' USING ERRCODE = '22023';
    END IF;
    IF v_orig.issuer_fiscal_identity_id IS DISTINCT FROM v_issuer_id THEN
      RAISE EXCEPTION 'a rectificativa is issued by the same issuer as the invoice it corrects'
        USING ERRCODE = '22023', HINT = 'issuer_changed';
    END IF;
    SELECT s.subtotal, s.payer_snapshot INTO v_st_sub, v_st_snap
    FROM private.invoice_standing(private.invoice_root(v_inv.id), v_inv.id) s;
    IF (v_inv.rectification_mode = 'difference' AND v_inv.subtotal = 0)
       OR (v_inv.rectification_mode = 'substitution'
           AND v_inv.subtotal = v_st_sub
           AND (v_payer_snap - 'fiscal_identity_id') IS NOT DISTINCT FROM (v_st_snap - 'fiscal_identity_id')) THEN
      RAISE EXCEPTION 'this rectificativa changes nothing of what stands' USING ERRCODE = '22023', HINT = 'no_change';
    END IF;
  END IF;

  v_operation := coalesce(
    v_inv.operation_date,
    v_orig.operation_date,
    (SELECT max((pf.performed_at AT TIME ZONE coalesce(nullif(v_ws.timezone, ''), 'Europe/Madrid'))::date)
       FROM public.invoice_line il
       JOIN public.performance pf ON pf.bolo_id = il.bolo_id AND pf.deleted_at IS NULL AND pf.status <> 'cancelled'
      WHERE il.invoice_id = v_inv.id)
  );
  IF v_operation = v_today THEN
    v_operation := NULL;
  END IF;

  v_year := extract(year FROM v_today)::integer;
  v_number := public.next_invoice_number(v_inv.workspace_id, v_inv.doc_type, v_issuer_id, v_year);

  UPDATE public.invoice SET
    status                    = 'issued',
    number                    = v_number,
    issued_on                 = v_today,
    operation_date            = v_operation,
    due_on                    = CASE WHEN due_on < v_today THEN v_today ELSE due_on END,
    expected_on               = CASE WHEN expected_on < v_today THEN v_today ELSE expected_on END,
    issuer_fiscal_identity_id = v_issuer_id,
    issuer_snapshot           = v_issuer_snap,
    payer_snapshot            = v_payer_snap,
    updated_at                = now()
  WHERE id = v_inv.id
  RETURNING * INTO v_inv;

  RETURN v_inv;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_invoice(p_invoice_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_inv    public.invoice;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_inv FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL;
  IF v_inv.id IS NULL THEN
    RAISE EXCEPTION 'invoice not found' USING ERRCODE = '42501';
  END IF;
  IF v_inv.project_id IS NOT NULL THEN
    IF NOT public.has_permission(v_inv.project_id, 'edit:money') THEN
      RAISE EXCEPTION 'edit:money required' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT private.model_is_workspace_finance(v_inv.workspace_id, v_caller) THEN
      RAISE EXCEPTION 'workspace finance permission required' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF v_inv.status <> 'draft' THEN
    RAISE EXCEPTION 'only draft invoices can be deleted — cancel it instead' USING ERRCODE = '22023';
  END IF;
  UPDATE public.invoice SET deleted_at = now() WHERE id = p_invoice_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_rectificativa(
  p_invoice_id uuid,
  p_mode text,
  p_code text,
  p_subject text,
  p_reason text,
  p_subtotal numeric
) RETURNS public.invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller   uuid := public.current_user_id();
  v_orig     public.invoice;
  v_inv      public.invoice;
  v_base     numeric;
  v_total    numeric;
  v_desc     text;
  v_bolo     uuid;
  v_t        record;
  v_amount   numeric;
  v_root     uuid;
  v_standing numeric;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_mode NOT IN ('difference', 'substitution') THEN
    RAISE EXCEPTION 'mode must be difference or substitution' USING ERRCODE = '22023';
  END IF;
  IF p_code NOT IN ('R1', 'R2', 'R3', 'R4') THEN
    RAISE EXCEPTION 'code must be R1, R2, R3 or R4' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_subject, '') !~ '^(0[1-9]|1[0-6]|8[0-5])$' THEN
    RAISE EXCEPTION 'subject must be a Facturae reason code' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'a rectificativa needs a reason' USING ERRCODE = '22023';
  END IF;
  IF p_subtotal < 0 OR (p_subtotal IS NULL AND p_mode = 'difference') THEN
    RAISE EXCEPTION 'the corrected base cannot be negative or missing' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_orig FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_orig.id IS NULL OR NOT (
    (v_orig.project_id IS NOT NULL AND public.has_permission(v_orig.project_id, 'edit:money'))
    OR (v_orig.project_id IS NULL AND private.model_is_workspace_finance(v_orig.workspace_id, v_caller))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;
  IF v_orig.doc_type NOT IN ('factura', 'rectificativa') OR v_orig.status NOT IN ('issued', 'paid') THEN
    RAISE EXCEPTION 'only an issued invoice is rectified' USING ERRCODE = '22023';
  END IF;
  v_root := private.invoice_root(v_orig.id);
  IF EXISTS (
    SELECT 1 FROM public.invoice r
    WHERE r.doc_type = 'rectificativa' AND r.status = 'draft' AND r.deleted_at IS NULL
      AND r.workspace_id = v_orig.workspace_id
      AND private.invoice_root(r.id) = v_root
  ) THEN
    RAISE EXCEPTION 'this invoice already has a draft rectificativa' USING ERRCODE = '22023', HINT = 'draft_exists';
  END IF;

  SELECT s.subtotal INTO v_standing FROM private.invoice_standing(v_root) s;
  v_base := round(CASE WHEN p_mode = 'difference' THEN p_subtotal - v_standing ELSE coalesce(p_subtotal, v_standing) END, 2);
  IF p_mode = 'difference' AND v_base = 0 THEN
    RAISE EXCEPTION 'a rectificativa by difference needs a different amount; to correct data, substitute'
      USING ERRCODE = '22023', HINT = 'no_difference';
  END IF;

  SELECT il.description, il.bolo_id INTO v_desc, v_bolo
  FROM public.invoice_line il WHERE il.invoice_id = v_orig.id
  ORDER BY il.created_at LIMIT 1;

  INSERT INTO public.invoice (
    workspace_id, project_id, status, doc_type, country, subtotal, total, currency,
    payer_organization_id, payer_fiscal_identity_id, operation_date, created_by,
    rectifies_invoice_id, rectification_mode, rectification_code, rectification_subject, rectification_reason
  ) VALUES (
    v_orig.workspace_id, v_orig.project_id, 'draft', 'rectificativa', v_orig.country, v_base, v_base,
    v_orig.currency, v_orig.payer_organization_id,
    coalesce(
      (SELECT fi.id FROM public.workspace_organization o
         JOIN public.fiscal_identity fi ON fi.id = o.fiscal_identity_id
          AND fi.workspace_id = o.workspace_id AND fi.kind = 'receiver' AND fi.deleted_at IS NULL
        WHERE o.id = v_orig.payer_organization_id AND o.deleted_at IS NULL),
      v_orig.payer_fiscal_identity_id
    ),
    v_orig.operation_date, v_caller,
    v_orig.id, p_mode, p_code, p_subject, btrim(p_reason)
  ) RETURNING * INTO v_inv;

  IF p_mode = 'substitution'
     AND v_base = (SELECT coalesce(sum(il.line_total), 0) FROM public.invoice_line il WHERE il.invoice_id = v_orig.id) THEN
    INSERT INTO public.invoice_line (workspace_id, invoice_id, bolo_id, description, quantity, unit_amount)
    SELECT v_orig.workspace_id, v_inv.id, il.bolo_id, il.description, il.quantity, il.unit_amount
    FROM public.invoice_line il WHERE il.invoice_id = v_orig.id ORDER BY il.created_at;
  ELSE
    INSERT INTO public.invoice_line (workspace_id, invoice_id, bolo_id, description, quantity, unit_amount)
    VALUES (v_orig.workspace_id, v_inv.id, v_bolo, coalesce(v_desc, v_orig.number), 1, v_base);
  END IF;

  v_total := v_base;
  FOR v_t IN
    SELECT label, kind, rate_pct, exempt_reason, ordinal
    FROM public.invoice_tax_line WHERE invoice_id = v_orig.id ORDER BY ordinal
  LOOP
    v_amount := CASE v_t.kind
      WHEN 'add'      THEN round(v_base * v_t.rate_pct / 100, 2)
      WHEN 'withhold' THEN -round(v_base * v_t.rate_pct / 100, 2)
      ELSE 0
    END;
    v_total := v_total + v_amount;
    INSERT INTO public.invoice_tax_line (
      workspace_id, invoice_id, label, kind, rate_pct, base_amount, amount, exempt_reason, ordinal
    ) VALUES (
      v_orig.workspace_id, v_inv.id, v_t.label, v_t.kind, v_t.rate_pct, v_base, v_amount, v_t.exempt_reason, v_t.ordinal
    );
  END LOOP;

  UPDATE public.invoice SET total = v_total WHERE id = v_inv.id RETURNING * INTO v_inv;
  RETURN v_inv;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_invoice_tax_lines(p_invoice_id uuid, p_tax_lines jsonb)
 RETURNS public.invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_inv     public.invoice;
  v_elem    jsonb;
  v_label   text;
  v_kind    text;
  v_rate    numeric;
  v_reason  text;
  v_amount  numeric;
  v_total   numeric;
  v_ordinal integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_tax_lines, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'tax_lines must be a JSON array' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_inv FROM public.invoice
  WHERE id = p_invoice_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_inv.id IS NULL OR NOT (
    (v_inv.project_id IS NOT NULL AND public.has_permission(v_inv.project_id, 'edit:money'))
    OR (v_inv.project_id IS NULL AND private.model_is_workspace_finance(v_inv.workspace_id, v_caller))
  ) THEN
    RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
  END IF;
  IF v_inv.status <> 'draft' THEN
    RAISE EXCEPTION 'only a draft changes its taxes' USING ERRCODE = '22023', HINT = 'invoice_final';
  END IF;

  DELETE FROM public.invoice_tax_line WHERE invoice_id = v_inv.id;
  v_total := v_inv.subtotal;

  FOR v_elem IN SELECT value FROM jsonb_array_elements(coalesce(p_tax_lines, '[]'::jsonb))
  LOOP
    v_label  := btrim(coalesce(v_elem->>'label', ''));
    v_kind   := coalesce(v_elem->>'kind', '');
    v_rate   := coalesce((v_elem->>'rate_pct')::numeric, 0);
    v_reason := nullif(btrim(coalesce(v_elem->>'exempt_reason', '')), '');
    IF v_label = '' OR length(v_label) > 60 THEN
      RAISE EXCEPTION 'tax line label is required' USING ERRCODE = '22023';
    END IF;
    IF v_kind NOT IN ('add', 'withhold', 'exempt') THEN
      RAISE EXCEPTION 'tax line kind must be add, withhold or exempt' USING ERRCODE = '22023';
    END IF;
    IF v_rate < 0 OR v_rate > 100 THEN
      RAISE EXCEPTION 'tax line rate must be between 0 and 100' USING ERRCODE = '22023';
    END IF;
    IF v_kind = 'exempt' AND v_reason IS NULL THEN
      RAISE EXCEPTION 'an exempt tax line needs a reason' USING ERRCODE = '22023';
    END IF;
    v_amount := CASE v_kind
      WHEN 'add'      THEN round(v_inv.subtotal * v_rate / 100, 2)
      WHEN 'withhold' THEN -round(v_inv.subtotal * v_rate / 100, 2)
      ELSE 0
    END;
    v_total := v_total + v_amount;
    INSERT INTO public.invoice_tax_line (
      workspace_id, invoice_id, label, kind, rate_pct, base_amount, amount, exempt_reason, ordinal
    ) VALUES (
      v_inv.workspace_id, v_inv.id, v_label, v_kind, v_rate, v_inv.subtotal, v_amount, v_reason, v_ordinal
    );
    v_ordinal := v_ordinal + 1;
  END LOOP;

  UPDATE public.invoice SET total = v_total WHERE id = v_inv.id RETURNING * INTO v_inv;
  RETURN v_inv;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_payment(
  p_invoice_id uuid DEFAULT NULL,
  p_amount numeric DEFAULT NULL,
  p_received_on date DEFAULT CURRENT_DATE,
  p_method public.payment_method DEFAULT 'transfer',
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_bolo_id uuid DEFAULT NULL,
  p_line_id uuid DEFAULT NULL,
  p_project_id uuid DEFAULT NULL,
  p_counterparty text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL
) RETURNS public.payment
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller       uuid := public.current_user_id();
  v_invoice      public.invoice;
  v_workspace_id uuid;
  v_project_id   uuid;
  v_anchors      integer := num_nonnulls(p_bolo_id, p_line_id, p_project_id);
  v_payment      public.payment;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'amount must be greater than zero' USING ERRCODE = '22023';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment
    FROM public.payment
    WHERE idempotency_key = p_idempotency_key;
    IF v_payment.id IS NOT NULL THEN
      RETURN v_payment;
    END IF;
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    IF v_anchors <> 0 THEN
      RAISE EXCEPTION 'a payment attaches to an invoice OR a scope anchor, not both'
        USING ERRCODE = '22023';
    END IF;

    SELECT * INTO v_invoice
    FROM public.invoice
    WHERE id = p_invoice_id AND deleted_at IS NULL
    FOR UPDATE;

    IF v_invoice.id IS NULL OR NOT (
      (v_invoice.project_id IS NOT NULL AND public.has_permission(v_invoice.project_id, 'edit:money'))
      OR (v_invoice.project_id IS NULL AND private.model_is_workspace_finance(v_invoice.workspace_id, v_caller))
    ) THEN
      RAISE EXCEPTION 'invoice not found or edit:money required' USING ERRCODE = '42501';
    END IF;
    IF v_invoice.status NOT IN ('issued', 'paid') THEN
      RAISE EXCEPTION 'payments require an issued invoice' USING ERRCODE = '22023';
    END IF;
    v_workspace_id := v_invoice.workspace_id;
  ELSE
    IF v_anchors <> 1 THEN
      RAISE EXCEPTION 'a payment needs an invoice or exactly one anchor (bolo, line or project)'
        USING ERRCODE = '22023';
    END IF;
    IF p_bolo_id IS NOT NULL THEN
      SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
      FROM public.bolo WHERE id = p_bolo_id AND deleted_at IS NULL;
    ELSIF p_line_id IS NOT NULL THEN
      SELECT workspace_id, project_id INTO v_workspace_id, v_project_id
      FROM public.line WHERE id = p_line_id AND deleted_at IS NULL;
    ELSE
      SELECT workspace_id, id INTO v_workspace_id, v_project_id
      FROM public.project WHERE id = p_project_id AND deleted_at IS NULL;
    END IF;
    IF v_project_id IS NULL OR NOT public.has_permission(v_project_id, 'edit:money') THEN
      RAISE EXCEPTION 'anchor not found or edit:money required' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.payment (
    workspace_id, invoice_id, amount, received_on, method, reference, notes,
    bolo_id, line_id, project_id, counterparty, category, idempotency_key, created_by
  ) VALUES (
    v_workspace_id,
    p_invoice_id,
    round(p_amount, 2),
    coalesce(p_received_on, CURRENT_DATE),
    coalesce(p_method, 'transfer'),
    nullif(btrim(coalesce(p_reference, '')), ''),
    nullif(btrim(coalesce(p_notes, '')), ''),
    p_bolo_id,
    p_line_id,
    p_project_id,
    nullif(btrim(coalesce(p_counterparty, '')), ''),
    nullif(btrim(coalesce(p_category, '')), ''),
    p_idempotency_key,
    v_caller
  )
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING * INTO v_payment;

  IF v_payment.id IS NULL AND p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment
    FROM public.payment
    WHERE idempotency_key = p_idempotency_key;
  END IF;

  RETURN v_payment;
END;
$function$;

CREATE OR REPLACE FUNCTION public.delete_payment(p_payment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_payment public.payment;
  v_ok      boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_payment
  FROM public.payment
  WHERE id = p_payment_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_payment.id IS NULL THEN
    RAISE EXCEPTION 'payment not found or forbidden' USING ERRCODE = '42501';
  END IF;

  IF v_payment.invoice_id IS NOT NULL THEN
    SELECT (
      (iv.project_id IS NOT NULL AND public.has_permission(iv.project_id, 'edit:money'))
      OR (iv.project_id IS NULL AND private.model_is_workspace_finance(iv.workspace_id, v_caller))
    ) INTO v_ok
    FROM public.invoice iv WHERE iv.id = v_payment.invoice_id AND iv.deleted_at IS NULL;
  ELSIF v_payment.bolo_id IS NOT NULL THEN
    SELECT public.has_permission(b.project_id, 'edit:money') INTO v_ok
    FROM public.bolo b WHERE b.id = v_payment.bolo_id AND b.deleted_at IS NULL;
  ELSIF v_payment.line_id IS NOT NULL THEN
    SELECT public.has_permission(l.project_id, 'edit:money') INTO v_ok
    FROM public.line l WHERE l.id = v_payment.line_id AND l.deleted_at IS NULL;
  ELSIF v_payment.project_id IS NOT NULL THEN
    v_ok := public.has_permission(v_payment.project_id, 'edit:money');
  END IF;

  IF NOT coalesce(v_ok, false) THEN
    RAISE EXCEPTION 'payment not found or forbidden' USING ERRCODE = '42501';
  END IF;

  UPDATE public.payment SET deleted_at = now() WHERE id = v_payment.id;
END;
$function$;

-- ============================================================================
-- P3 · SALAS DE EQUIPO Y CÍRCULOS CON PRIVACIDAD REAL
-- ============================================================================

CREATE TABLE public.workspace_circle (
  id           uuid PRIMARY KEY DEFAULT public.uuid_generate_v7(),
  workspace_id uuid NOT NULL REFERENCES public.workspace (id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  visibility   text NOT NULL DEFAULT 'open' CHECK (visibility IN ('open', 'closed')),
  description  text CHECK (description IS NULL OR length(btrim(description)) <= 280),
  created_by   uuid REFERENCES public.user_profile (user_id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  archived_at  timestamptz,
  CONSTRAINT workspace_circle_id_workspace_key UNIQUE (id, workspace_id)
);

COMMENT ON TABLE public.workspace_circle IS
  'ADR-351 (P3): círculo/subgrupo de comunicación dentro de un espacio (abierto al equipo interno o cerrado estrictamente a sus miembros, sin bypass de admin).';

CREATE INDEX workspace_circle_workspace_idx
  ON public.workspace_circle (workspace_id) WHERE archived_at IS NULL;

CREATE TABLE public.workspace_circle_member (
  circle_id    uuid NOT NULL,
  workspace_id uuid NOT NULL,
  user_id      uuid NOT NULL REFERENCES public.user_profile (user_id) ON DELETE CASCADE,
  added_by     uuid REFERENCES public.user_profile (user_id) ON DELETE SET NULL,
  added_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (circle_id, user_id),
  CONSTRAINT workspace_circle_member_circle_fk
    FOREIGN KEY (circle_id, workspace_id)
    REFERENCES public.workspace_circle (id, workspace_id) ON DELETE CASCADE
);

COMMENT ON TABLE public.workspace_circle_member IS
  'ADR-351 (P3): membresía explícita de un círculo. En círculos cerrados, es la única puerta de lectura/escritura (incluso frente a owner/admin).';

CREATE INDEX workspace_circle_member_user_idx
  ON public.workspace_circle_member (user_id, workspace_id);

CREATE TRIGGER workspace_circle_set_updated_at BEFORE UPDATE ON public.workspace_circle
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER workspace_circle_guard_ws BEFORE UPDATE ON public.workspace_circle
  FOR EACH ROW EXECUTE FUNCTION public.guard_immutable_workspace_id();

-- Regla canónica de lectura de un círculo (SIN bypass de owner/admin en cerrados).
CREATE OR REPLACE FUNCTION private.can_read_circle(
  p_circle_id uuid,
  p_user_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT p_circle_id IS NOT NULL AND p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.workspace_circle c
    JOIN public.membership w
      ON w.level = 'workspace'
     AND w.workspace_id = c.workspace_id
     AND w.user_id = p_user_id
     AND w.accepted_at IS NOT NULL
    WHERE c.id = p_circle_id
      AND c.archived_at IS NULL
      AND (
        (c.visibility = 'open' AND w.workspace_role IN ('owner', 'admin', 'member', 'viewer'))
        OR (
          c.visibility = 'closed'
          AND EXISTS (
            SELECT 1 FROM public.workspace_circle_member cm
            WHERE cm.circle_id = c.id AND cm.user_id = p_user_id
          )
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION private.can_read_circle(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.can_read_circle(uuid, uuid) TO authenticated;

ALTER TABLE public.workspace_circle        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_circle        FORCE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_circle_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workspace_circle_member FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.workspace_circle, public.workspace_circle_member FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.workspace_circle, public.workspace_circle_member TO authenticated;
GRANT ALL ON TABLE public.workspace_circle, public.workspace_circle_member TO service_role;

CREATE POLICY workspace_circle_select ON public.workspace_circle
  FOR SELECT TO authenticated
  USING (private.can_read_circle(id, (SELECT public.current_user_id())));

CREATE POLICY workspace_circle_member_select ON public.workspace_circle_member
  FOR SELECT TO authenticated
  USING (private.can_read_circle(circle_id, (SELECT public.current_user_id())));

-- Extender `public.thread` con anclas `circle_id` y `workspace_general`.
ALTER TABLE public.thread
  ADD COLUMN IF NOT EXISTS circle_id uuid REFERENCES public.workspace_circle (id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS workspace_general boolean NOT NULL DEFAULT false;

ALTER TABLE public.thread DROP CONSTRAINT IF EXISTS thread_one_anchor;
ALTER TABLE public.thread ADD CONSTRAINT thread_one_anchor CHECK (
  num_nonnulls(project_id, line_id, bolo_id, conversation_id, circle_id)
  + (CASE WHEN workspace_general THEN 1 ELSE 0 END) = 1
);

ALTER TABLE public.thread DROP CONSTRAINT IF EXISTS thread_circle_no_facet;
ALTER TABLE public.thread ADD CONSTRAINT thread_circle_no_facet CHECK (
  (circle_id IS NULL OR facet_id IS NULL) AND (NOT workspace_general OR facet_id IS NULL)
);

ALTER TABLE public.thread DROP CONSTRAINT IF EXISTS thread_anchor_key;
ALTER TABLE public.thread ADD CONSTRAINT thread_anchor_key
  UNIQUE NULLS NOT DISTINCT (workspace_id, project_id, line_id, bolo_id, conversation_id, circle_id, workspace_general, facet_id);

CREATE INDEX IF NOT EXISTS thread_circle_idx
  ON public.thread (circle_id) WHERE circle_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS thread_workspace_general_idx
  ON public.thread (workspace_id) WHERE workspace_general;

CREATE OR REPLACE FUNCTION private.guard_thread()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_ws    uuid;
  v_level public.container_level;
BEGIN
  IF NEW.conversation_id IS NOT NULL THEN
    IF NEW.facet_id IS NOT NULL THEN
      RAISE EXCEPTION 'a conversation thread has no facet' USING ERRCODE = '42501';
    END IF;
    SELECT c.workspace_id INTO v_ws
    FROM public.conversation c
    WHERE c.id = NEW.conversation_id AND c.deleted_at IS NULL;
  ELSIF NEW.circle_id IS NOT NULL THEN
    IF NEW.facet_id IS NOT NULL THEN
      RAISE EXCEPTION 'a circle thread has no facet' USING ERRCODE = '42501';
    END IF;
    SELECT c.workspace_id INTO v_ws
    FROM public.workspace_circle c
    WHERE c.id = NEW.circle_id AND c.archived_at IS NULL;
  ELSIF NEW.workspace_general THEN
    IF NEW.facet_id IS NOT NULL THEN
      RAISE EXCEPTION 'a workspace general thread has no facet' USING ERRCODE = '42501';
    END IF;
    SELECT w.id INTO v_ws
    FROM public.workspace w
    WHERE w.id = NEW.workspace_id AND w.deleted_at IS NULL;
  ELSE
    v_level := CASE
      WHEN NEW.bolo_id IS NOT NULL THEN 'bolo'
      WHEN NEW.line_id IS NOT NULL THEN 'line'
      ELSE 'project'
    END;
    v_ws := private.thread_container_workspace(v_level, coalesce(NEW.bolo_id, NEW.line_id, NEW.project_id));
  END IF;

  IF v_ws IS NULL OR v_ws IS DISTINCT FROM NEW.workspace_id THEN
    RAISE EXCEPTION 'thread anchor not found' USING ERRCODE = '42501';
  END IF;
  IF NEW.facet_id IS NOT NULL AND NOT private.facet_active_at(v_level, v_ws, NEW.facet_id) THEN
    RAISE EXCEPTION 'facet has no thread here' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION private.guard_thread_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.project_id        IS DISTINCT FROM OLD.project_id
  OR NEW.line_id           IS DISTINCT FROM OLD.line_id
  OR NEW.bolo_id           IS DISTINCT FROM OLD.bolo_id
  OR NEW.conversation_id   IS DISTINCT FROM OLD.conversation_id
  OR NEW.circle_id         IS DISTINCT FROM OLD.circle_id
  OR NEW.workspace_general IS DISTINCT FROM OLD.workspace_general
  OR NEW.facet_id          IS DISTINCT FROM OLD.facet_id
  OR NEW.created_at        IS DISTINCT FROM OLD.created_at
  OR (NEW.created_by IS DISTINCT FROM OLD.created_by AND NEW.created_by IS NOT NULL) THEN
    RAISE EXCEPTION 'thread anchors are immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

-- Lectura unificada de hilos (incluye espacio general, círculos y proyectos).
CREATE OR REPLACE FUNCTION private.thread_readable_v2(
  p_workspace_id uuid,
  p_conversation_id uuid,
  p_project_id uuid,
  p_line_id uuid,
  p_bolo_id uuid,
  p_circle_id uuid,
  p_workspace_general boolean,
  p_facet_id uuid,
  p_user_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN p_circle_id IS NOT NULL THEN
      p_facet_id IS NULL AND private.can_read_circle(p_circle_id, p_user_id)
    WHEN p_workspace_general THEN
      p_facet_id IS NULL AND private.model_has_workspace_role(
        p_workspace_id, p_user_id, ARRAY['owner', 'admin', 'member', 'viewer']::public.membership_role[]
      )
    ELSE
      private.thread_readable(p_conversation_id, p_project_id, p_line_id, p_bolo_id, p_facet_id, p_user_id)
  END;
$function$;

CREATE OR REPLACE FUNCTION private.thread_readable_by_caller_v2(
  p_workspace_id uuid,
  p_conversation_id uuid,
  p_project_id uuid,
  p_line_id uuid,
  p_bolo_id uuid,
  p_circle_id uuid,
  p_workspace_general boolean,
  p_facet_id uuid
) RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT private.thread_readable_v2(
    p_workspace_id, p_conversation_id, p_project_id, p_line_id, p_bolo_id,
    p_circle_id, p_workspace_general, p_facet_id, (SELECT public.current_user_id())
  );
$function$;

REVOKE ALL ON FUNCTION private.thread_readable_v2(uuid, uuid, uuid, uuid, uuid, uuid, boolean, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.thread_readable_by_caller_v2(uuid, uuid, uuid, uuid, uuid, uuid, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.thread_readable_by_caller_v2(uuid, uuid, uuid, uuid, uuid, uuid, boolean, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.can_read_thread(p_thread_id uuid, p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT coalesce((
    SELECT private.thread_readable_v2(
      t.workspace_id, t.conversation_id, t.project_id, t.line_id, t.bolo_id,
      t.circle_id, t.workspace_general, t.facet_id, p_user_id
    )
    FROM public.thread t
    WHERE t.id = p_thread_id
  ), false);
$function$;

ALTER POLICY thread_select ON public.thread
  USING (
    private.thread_readable_by_caller_v2(
      workspace_id, conversation_id, project_id, line_id, bolo_id, circle_id, workspace_general, facet_id
    )
  );

-- `post_message`: misma firma de 5 parámetros; ahora admite `bolo`, `conversation`,
-- `project`, `workspace` y `circle`.
CREATE OR REPLACE FUNCTION public.post_message(
  p_anchor_kind text,
  p_anchor_id uuid,
  p_body text,
  p_facet_id uuid DEFAULT NULL::uuid,
  p_performance_id uuid DEFAULT NULL::uuid
) RETURNS public.message
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_body    text := btrim(coalesce(p_body, ''));
  v_bolo    uuid;
  v_conv    uuid;
  v_proj    uuid;
  v_circle  uuid;
  v_ws_gen  boolean := false;
  v_ws      uuid;
  v_thread  uuid;
  v_row     public.message;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_anchor_kind IS NULL OR p_anchor_kind NOT IN ('bolo', 'conversation', 'project', 'workspace', 'circle') THEN
    RAISE EXCEPTION 'anchor kind must be bolo, conversation, project, workspace or circle' USING ERRCODE = '22023';
  END IF;

  IF p_anchor_kind = 'conversation' THEN
    IF p_facet_id IS NOT NULL OR NOT private.can_read_conversation(p_anchor_id, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_conv := p_anchor_id;
    SELECT c.workspace_id INTO v_ws FROM public.conversation c WHERE c.id = v_conv;
  ELSIF p_anchor_kind = 'bolo' THEN
    IF NOT private.can_read_container_thread('bolo', p_anchor_id, p_facet_id, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_bolo := p_anchor_id;
    v_ws := private.thread_container_workspace('bolo', v_bolo);
  ELSIF p_anchor_kind = 'project' THEN
    IF p_facet_id IS NOT NULL OR NOT private.can_read_container_thread('project', p_anchor_id, NULL, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_proj := p_anchor_id;
    v_ws := private.thread_container_workspace('project', v_proj);
  ELSIF p_anchor_kind = 'workspace' THEN
    IF p_facet_id IS NOT NULL
       OR NOT private.model_has_workspace_role(p_anchor_id, v_caller, ARRAY['owner', 'admin', 'member', 'viewer']::public.membership_role[]) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_ws := p_anchor_id;
    v_ws_gen := true;
  ELSIF p_anchor_kind = 'circle' THEN
    IF p_facet_id IS NOT NULL OR NOT private.can_read_circle(p_anchor_id, v_caller) THEN
      RAISE EXCEPTION 'thread not found' USING ERRCODE = '42501';
    END IF;
    v_circle := p_anchor_id;
    SELECT c.workspace_id INTO v_ws FROM public.workspace_circle c WHERE c.id = v_circle;
  END IF;

  IF length(v_body) NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'body must be 1 to 10000 characters' USING ERRCODE = '22023';
  END IF;
  IF p_performance_id IS NOT NULL AND (v_bolo IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.performance pf
    WHERE pf.id = p_performance_id AND pf.bolo_id = v_bolo AND pf.deleted_at IS NULL
  )) THEN
    RAISE EXCEPTION 'the performance does not hang from this bolo' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.thread (workspace_id, project_id, bolo_id, conversation_id, circle_id, workspace_general, facet_id, created_by)
  VALUES (v_ws, v_proj, v_bolo, v_conv, v_circle, v_ws_gen, p_facet_id, v_caller)
  ON CONFLICT ON CONSTRAINT thread_anchor_key DO NOTHING;

  SELECT t.id INTO v_thread
  FROM public.thread t
  WHERE t.workspace_id = v_ws
    AND t.project_id IS NOT DISTINCT FROM v_proj
    AND t.line_id IS NULL
    AND t.bolo_id IS NOT DISTINCT FROM v_bolo
    AND t.conversation_id IS NOT DISTINCT FROM v_conv
    AND t.circle_id IS NOT DISTINCT FROM v_circle
    AND t.workspace_general = v_ws_gen
    AND t.facet_id IS NOT DISTINCT FROM p_facet_id;

  INSERT INTO public.message (thread_id, workspace_id, author_id, performance_id, body)
  VALUES (v_thread, v_ws, v_caller, p_performance_id, v_body)
  RETURNING * INTO v_row;

  UPDATE public.thread
  SET last_message_at = greatest(coalesce(last_message_at, v_row.created_at), v_row.created_at)
  WHERE id = v_thread;

  INSERT INTO public.thread_read (thread_id, user_id, last_read_at)
  VALUES (v_thread, v_caller, v_row.created_at)
  ON CONFLICT (thread_id, user_id)
  DO UPDATE SET last_read_at = greatest(public.thread_read.last_read_at, excluded.last_read_at);

  RETURN v_row;
END;
$function$;

-- `thread_audience`: misma firma de 3 parámetros; soporta las 5 anclas y marca
-- si hay personas externas (`finance`/`guest`) dentro del hilo.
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
        WHERE cm.circle_id = v_circle.id AND wm.workspace_role IN ('finance', 'guest')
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

-- Gestión de círculos: crear, editar/archivar y actualizar miembros.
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

  -- El creador siempre entra como miembro del círculo.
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

CREATE OR REPLACE FUNCTION public.update_workspace_circle(
  p_circle_id uuid,
  p_name text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_archived boolean DEFAULT NULL
) RETURNS public.workspace_circle
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_circle public.workspace_circle;
  v_can    boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_circle FROM public.workspace_circle WHERE id = p_circle_id FOR UPDATE;
  IF v_circle.id IS NULL THEN
    RAISE EXCEPTION 'circle not found' USING ERRCODE = '42501';
  END IF;

  IF v_circle.visibility = 'closed' THEN
    -- En cerrados, solo sus miembros internos (nunca un admin ajeno ni un externo).
    v_can := EXISTS (
      SELECT 1 FROM public.workspace_circle_member cm
      WHERE cm.circle_id = v_circle.id AND cm.user_id = v_caller
    ) AND private.model_has_workspace_role(v_circle.workspace_id, v_caller, ARRAY['owner', 'admin', 'member']::public.membership_role[]);
  ELSE
    v_can := v_circle.created_by = v_caller OR public.is_workspace_admin(v_circle.workspace_id);
  END IF;

  IF NOT v_can THEN
    RAISE EXCEPTION 'circle not found' USING ERRCODE = '42501';
  END IF;

  UPDATE public.workspace_circle SET
    name        = CASE WHEN p_name IS NOT NULL THEN btrim(p_name) ELSE name END,
    description = CASE WHEN p_description IS NOT NULL THEN nullif(btrim(p_description), '') ELSE description END,
    archived_at = CASE
      WHEN p_archived IS TRUE THEN coalesce(archived_at, now())
      WHEN p_archived IS FALSE THEN NULL
      ELSE archived_at
    END
  WHERE id = v_circle.id
  RETURNING * INTO v_circle;

  RETURN v_circle;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_workspace_circle_members(
  p_circle_id uuid,
  p_user_ids uuid[]
) RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_circle public.workspace_circle;
  v_valid  uuid[];
  v_can    boolean := false;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_circle FROM public.workspace_circle WHERE id = p_circle_id AND archived_at IS NULL FOR UPDATE;
  IF v_circle.id IS NULL THEN
    RAISE EXCEPTION 'circle not found' USING ERRCODE = '42501';
  END IF;

  IF v_circle.visibility = 'closed' THEN
    v_can := EXISTS (
      SELECT 1 FROM public.workspace_circle_member cm
      WHERE cm.circle_id = v_circle.id AND cm.user_id = v_caller
    ) AND private.model_has_workspace_role(v_circle.workspace_id, v_caller, ARRAY['owner', 'admin', 'member']::public.membership_role[]);
  ELSE
    v_can := v_circle.created_by = v_caller OR public.is_workspace_admin(v_circle.workspace_id);
  END IF;

  IF NOT v_can THEN
    RAISE EXCEPTION 'circle not found' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(array_agg(DISTINCT m.user_id), '{}'::uuid[]) INTO v_valid
  FROM public.membership m
  WHERE m.level = 'workspace'
    AND m.workspace_id = v_circle.workspace_id
    AND m.accepted_at IS NOT NULL
    AND m.user_id = ANY (coalesce(p_user_ids, '{}'::uuid[]));

  IF v_circle.visibility = 'closed' AND cardinality(v_valid) = 0 THEN
    RAISE EXCEPTION 'a closed circle must keep at least one member' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.workspace_circle_member
  WHERE circle_id = v_circle.id
    AND NOT (user_id = ANY (v_valid));

  INSERT INTO public.workspace_circle_member (circle_id, workspace_id, user_id, added_by)
  SELECT v_circle.id, v_circle.workspace_id, uid, v_caller
  FROM unnest(v_valid) AS uid
  ON CONFLICT DO NOTHING;
END;
$function$;

-- Listado de salas de equipo (General del espacio + Círculos + Espectáculos)
-- respetando estrictamente la privacidad de cada una.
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
    JOIN public.workspace w ON w.id = m.workspace_id AND w.deleted_at IS NULL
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
    -- 1. General de cada compañía (solo miembros internos)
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

    -- 2. Círculos legibles (abiertos o cerrados donde soy miembro)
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
        WHERE cm.circle_id = c.id AND m2.workspace_role IN ('finance', 'guest')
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

    -- 3. Hilo de equipo por espectáculo activo al que pertenezco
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

-- Cargar un hilo de sala (espacio general, círculo o espectáculo) con sus mensajes y metadatos.
CREATE OR REPLACE FUNCTION public.room_thread(
  p_anchor_kind text,
  p_anchor_id uuid
) RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_ws     uuid;
  v_title  text;
  v_vis    text := 'open';
  v_desc   text;
  v_thread public.thread;
  v_can_manage boolean := false;
BEGIN
  IF v_caller IS NULL OR p_anchor_kind NOT IN ('workspace', 'circle', 'project') THEN
    RAISE EXCEPTION 'room not found' USING ERRCODE = '42501';
  END IF;

  IF p_anchor_kind = 'workspace' THEN
    IF NOT private.model_has_workspace_role(p_anchor_id, v_caller, ARRAY['owner', 'admin', 'member', 'viewer']::public.membership_role[]) THEN
      RAISE EXCEPTION 'room not found' USING ERRCODE = '42501';
    END IF;
    SELECT w.id, w.name INTO v_ws, v_title FROM public.workspace w WHERE w.id = p_anchor_id AND w.deleted_at IS NULL;
    SELECT * INTO v_thread FROM public.thread t WHERE t.workspace_id = v_ws AND t.workspace_general = true AND t.facet_id IS NULL;
  ELSIF p_anchor_kind = 'circle' THEN
    IF NOT private.can_read_circle(p_anchor_id, v_caller) THEN
      RAISE EXCEPTION 'room not found' USING ERRCODE = '42501';
    END IF;
    SELECT c.workspace_id, c.name, c.visibility, c.description,
           CASE WHEN c.visibility = 'closed' THEN
             private.model_has_workspace_role(c.workspace_id, v_caller, ARRAY['owner', 'admin', 'member']::public.membership_role[])
           ELSE
             c.created_by = v_caller OR public.is_workspace_admin(c.workspace_id)
           END
      INTO v_ws, v_title, v_vis, v_desc, v_can_manage
    FROM public.workspace_circle c WHERE c.id = p_anchor_id;
    SELECT * INTO v_thread FROM public.thread t WHERE t.circle_id = p_anchor_id AND t.facet_id IS NULL;
  ELSIF p_anchor_kind = 'project' THEN
    IF NOT private.can_read_container_thread('project', p_anchor_id, NULL, v_caller) THEN
      RAISE EXCEPTION 'room not found' USING ERRCODE = '42501';
    END IF;
    SELECT p.workspace_id, p.name INTO v_ws, v_title FROM public.project p WHERE p.id = p_anchor_id AND p.deleted_at IS NULL;
    SELECT * INTO v_thread FROM public.thread t WHERE t.project_id = p_anchor_id AND t.facet_id IS NULL;
  END IF;

  IF v_ws IS NULL THEN
    RAISE EXCEPTION 'room not found' USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'anchor_kind', p_anchor_kind,
    'anchor_id', p_anchor_id,
    'workspace_id', v_ws,
    'title', v_title,
    'visibility', v_vis,
    'description', v_desc,
    'can_manage', v_can_manage,
    'thread_id', v_thread.id,
    'last_message_at', v_thread.last_message_at
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_workspace_circle(uuid, text, text, uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_workspace_circle(uuid, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_workspace_circle_members(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_workspace_rooms(uuid[], uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.room_thread(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace_circle(uuid, text, text, uuid[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_workspace_circle(uuid, text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_workspace_circle_members(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_workspace_rooms(uuid[], uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.room_thread(text, uuid) TO authenticated;

-- ============================================================================
-- P4 · ESPACIO PERSONAL VS. EQUIPO + DISPONIBILIDAD CRUZADA CIEGA
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_workspace_kind(
  p_workspace_id uuid,
  p_kind public.workspace_kind
) RETURNS public.workspace
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_ws     public.workspace;
BEGIN
  IF v_caller IS NULL OR NOT public.is_workspace_admin(p_workspace_id) THEN
    RAISE EXCEPTION 'workspace admin required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.workspace
  SET kind = p_kind, updated_at = now()
  WHERE id = p_workspace_id AND deleted_at IS NULL
  RETURNING * INTO v_ws;
  IF v_ws.id IS NULL THEN
    RAISE EXCEPTION 'workspace not found' USING ERRCODE = 'P0002';
  END IF;
  RETURN v_ws;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_workspace_kind(uuid, public.workspace_kind) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_workspace_kind(uuid, public.workspace_kind) TO authenticated;

-- Disponibilidad cruzada ciega (build/identity-access.md § 199):
-- opt-in por persona y espacio de destino.
ALTER TABLE public.membership
  ADD COLUMN IF NOT EXISTS share_cross_workspace_busy boolean NOT NULL DEFAULT false;

ALTER TABLE public.membership DROP CONSTRAINT IF EXISTS membership_cross_busy_workspace_only;
ALTER TABLE public.membership ADD CONSTRAINT membership_cross_busy_workspace_only
  CHECK (NOT share_cross_workspace_busy OR level = 'workspace');

CREATE OR REPLACE FUNCTION public.set_my_cross_workspace_busy(
  p_workspace_id uuid,
  p_enabled boolean
) RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.membership
  SET share_cross_workspace_busy = coalesce(p_enabled, false)
  WHERE level = 'workspace'
    AND workspace_id = p_workspace_id
    AND user_id = v_caller
    AND accepted_at IS NOT NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership not found' USING ERRCODE = '42501';
  END IF;
END;
$function$;

-- Devuelve ÚNICAMENTE `(workspace_id, person_id, busy_day, full_name, slug)`
-- para personas que han activado `share_cross_workspace_busy` en ese espacio.
-- Jamás devuelve título, sala, cliente, proyecto ni nombre del otro espacio.
CREATE OR REPLACE FUNCTION public.get_cross_workspace_busy_in_window(
  p_from date,
  p_to date,
  p_workspace_ids uuid[] DEFAULT NULL
) RETURNS TABLE(
  workspace_id uuid,
  person_id uuid,
  busy_day date,
  full_name text,
  slug text
)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH target_ws AS (
    SELECT m.workspace_id
    FROM public.membership m
    WHERE m.level = 'workspace'
      AND m.user_id = (SELECT public.current_user_id())
      AND m.accepted_at IS NOT NULL
      AND m.workspace_role IN ('owner', 'admin', 'member', 'viewer')
      AND (p_workspace_ids IS NULL OR cardinality(p_workspace_ids) = 0 OR m.workspace_id = ANY (p_workspace_ids))
  ),
  opted_in AS (
    SELECT m.workspace_id, m.user_id, up.person_id, wp.full_name, wp.slug
    FROM target_ws tw
    JOIN public.membership m
      ON m.level = 'workspace'
     AND m.workspace_id = tw.workspace_id
     AND m.accepted_at IS NOT NULL
     AND m.share_cross_workspace_busy = true
    JOIN public.user_profile up ON up.user_id = m.user_id AND up.person_id IS NOT NULL
    JOIN public.workspace_person wp
      ON wp.workspace_id = tw.workspace_id
     AND wp.person_id = up.person_id
     AND wp.deleted_at IS NULL
  ),
  other_days AS (
    -- Funciones confirmadas o en opción en OTRO espacio donde la persona va por reparto/equipo/voy
    SELECT o.workspace_id, o.person_id, pf.performed_at AS busy_day, o.full_name, o.slug
    FROM opted_in o
    JOIN public.membership om
      ON om.level = 'workspace' AND om.user_id = o.user_id
     AND om.accepted_at IS NOT NULL AND om.workspace_id <> o.workspace_id
    JOIN public.performance pf
      ON pf.workspace_id = om.workspace_id
     AND pf.deleted_at IS NULL
     AND pf.status <> 'cancelled'
     AND pf.performed_at BETWEEN p_from AND p_to
    WHERE EXISTS (
      SELECT 1 FROM public.cast_member cm
      WHERE cm.project_id = pf.project_id AND cm.person_id = o.person_id AND cm.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.cast_override co
          WHERE co.performance_id = pf.id AND co.replaces_person_id = o.person_id AND co.deleted_at IS NULL
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.cast_override co
      WHERE co.performance_id = pf.id AND co.person_id = o.person_id AND co.deleted_at IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.crew_assignment ca
      WHERE ca.performance_id = pf.id AND ca.person_id = o.person_id AND ca.deleted_at IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM public.commitment_person cp
      WHERE cp.performance_id = pf.id AND cp.person_id = o.person_id AND cp.state = 'going'
    )

    UNION

    -- Bloques de indisponibilidad de esa persona en OTRO espacio
    SELECT o.workspace_id, o.person_id, gs::date AS busy_day, o.full_name, o.slug
    FROM opted_in o
    JOIN public.membership om
      ON om.level = 'workspace' AND om.user_id = o.user_id
     AND om.accepted_at IS NOT NULL AND om.workspace_id <> o.workspace_id
    JOIN public.availability_block ab
      ON ab.workspace_id = om.workspace_id
     AND ab.person_id = o.person_id
     AND ab.deleted_at IS NULL
     AND ab.certainty = 'unavailable'
     AND ab.ends_on >= p_from
     AND ab.starts_on <= p_to
    CROSS JOIN LATERAL generate_series(
      greatest(ab.starts_on, p_from),
      least(ab.ends_on, p_to),
      interval '1 day'
    ) gs
  )
  SELECT DISTINCT od.workspace_id, od.person_id, od.busy_day, od.full_name, od.slug
  FROM other_days od
  ORDER BY od.busy_day, od.person_id;
$function$;

REVOKE ALL ON FUNCTION public.set_my_cross_workspace_busy(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_cross_workspace_busy_in_window(date, date, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_cross_workspace_busy(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_cross_workspace_busy_in_window(date, date, uuid[]) TO authenticated;

-- ============================================================================
-- P5 · PAQUETE `tecnica` + RESUMEN LEGIBLE «QUIÉN VE QUÉ»
-- ============================================================================

INSERT INTO public.access_preset (key, sort, container_verb, can_edit_meta)
VALUES ('tecnica', 25, 'view', false)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.access_preset_facet (preset_key, facet_key, verb) VALUES
  ('tecnica', 'materials',    'edit'),
  ('tecnica', 'tecnica',      'edit'),
  ('tecnica', 'logistica',    'view'),
  ('tecnica', 'full_de_ruta', 'view'),
  ('tecnica', 'comidas',      'view')
ON CONFLICT (preset_key, facet_key) DO NOTHING;

-- Resumen legible de miembros para Ajustes › Espacios y personas (solo admin):
-- qué espectáculos (con paquete) y qué círculos abiertos/visibles tiene cada persona.
-- Respeta la privacidad de círculos cerrados: solo cuenta los círculos cerrados
-- que el propio admin que llama también puede leer.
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

REVOKE ALL ON FUNCTION public.list_workspace_member_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_workspace_member_overview(uuid) TO authenticated;
