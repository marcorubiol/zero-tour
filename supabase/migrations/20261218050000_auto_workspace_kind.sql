-- Enmienda ADR-351 (P4): `workspace.kind` automático sin selector manual en UI.
--
-- 1. Todo espacio creado desde la app (`create_workspace`) nace como `team`
--    (el espacio personal del alta sigue naciendo `personal` en `handle_new_user`).
-- 2. Si a un espacio `personal` entra un segundo miembro interno aceptado
--    (`owner`, `admin`, `member`, `viewer`), pasa automáticamente a `team`
--    (un invitado puntual `guest` o `finance` no convierte un espacio personal
--    en compañía).
--
-- Rollback:
--   DROP TRIGGER IF EXISTS workspace_promote_kind_on_team_member ON public.membership;
--   DROP FUNCTION IF EXISTS private.promote_workspace_kind_on_team_member();
--   (y restaurar `'personal'` en `public.create_workspace`).

CREATE OR REPLACE FUNCTION public.create_workspace(
  p_name text,
  p_slug text DEFAULT NULL::text,
  p_accent text DEFAULT NULL::text,
  p_description text DEFAULT NULL::text
) RETURNS public.workspace
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller      uuid := public.current_user_id();
  v_account_id  uuid;
  v_accent      text;
  v_description text;
  v_workspace   public.workspace;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) = 0 THEN
    RAISE EXCEPTION 'name cannot be empty' USING ERRCODE = '22023';
  END IF;

  SELECT a.id INTO v_account_id
  FROM public.account a
  JOIN public.account_membership am ON am.account_id = a.id
  WHERE a.kind = 'personal'
    AND a.deleted_at IS NULL
    AND am.user_id = v_caller
    AND am.role = 'owner'
    AND am.accepted_at IS NOT NULL
    AND am.revoked_at IS NULL
  ORDER BY am.invited_at ASC
  LIMIT 1;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'caller has no personal account — cannot create workspace'
      USING ERRCODE = '42501';
  END IF;

  v_accent := NULLIF(trim(COALESCE(p_accent, '')), '');
  v_description := NULLIF(trim(COALESCE(p_description, '')), '');

  INSERT INTO public.workspace (slug, name, kind, account_id, accent, description)
  VALUES (public.generate_workspace_sid(), trim(p_name), 'team', v_account_id, v_accent, v_description)
  RETURNING * INTO v_workspace;

  INSERT INTO public.membership (workspace_id, level, user_id, workspace_role, accepted_at)
  VALUES (v_workspace.id, 'workspace', v_caller, 'owner', now());

  RETURN v_workspace;
END;
$function$;

CREATE OR REPLACE FUNCTION private.promote_workspace_kind_on_team_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_internal_count integer;
BEGIN
  IF NEW.level = 'workspace'
     AND NEW.accepted_at IS NOT NULL
     AND NEW.workspace_role IN ('owner', 'admin', 'member', 'viewer') THEN
    SELECT count(DISTINCT m.user_id) INTO v_internal_count
    FROM public.membership m
    WHERE m.level = 'workspace'
      AND m.workspace_id = NEW.workspace_id
      AND m.accepted_at IS NOT NULL
      AND m.workspace_role IN ('owner', 'admin', 'member', 'viewer');

    IF v_internal_count >= 2 THEN
      UPDATE public.workspace
      SET kind = 'team', updated_at = now()
      WHERE id = NEW.workspace_id
        AND kind = 'personal'
        AND deleted_at IS NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS workspace_promote_kind_on_team_member ON public.membership;
CREATE TRIGGER workspace_promote_kind_on_team_member
  AFTER INSERT OR UPDATE OF accepted_at, workspace_role ON public.membership
  FOR EACH ROW
  EXECUTE FUNCTION private.promote_workspace_kind_on_team_member();
