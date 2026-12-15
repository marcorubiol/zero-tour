-- ── Project icon (3A + 3B, 2026-12-15) ──────────────────────────────────────
-- Adds a nullable `icon` column to `public.project` so each show can carry a
-- curated geometric icon on its identity tile (NULL = deterministic default
-- from slug/name in the client). `update_project` learns the `icon` key in its
-- jsonb patch (`''` or `null` clears back to auto).
--
-- Additive only — no data deleted, existing rows default to NULL.
--
-- Rollback:
--   1. Restore `public.update_project(uuid, jsonb)` from
--      `supabase/migrations/20261203200000_project_editors.sql` (lines 231–290).
--   2. ALTER TABLE public.project DROP CONSTRAINT IF EXISTS project_icon_check;
--   3. ALTER TABLE public.project DROP COLUMN IF EXISTS icon;

ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS icon text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'project_icon_check'
      AND conrelid = 'public.project'::regclass
  ) THEN
    ALTER TABLE public.project
      ADD CONSTRAINT project_icon_check CHECK (
        icon IS NULL
        OR icon IN (
          'peaks', 'grid', 'pulse', 'stage', 'compass', 'sun',
          'wave', 'spark', 'route', 'rings', 'prism', 'note'
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.project.icon IS
  'Geometric icon key for the show identity tile (peaks|grid|pulse|stage|compass|sun|wave|spark|route|rings|prism|note). NULL = deterministic auto-assignment in client.';

CREATE OR REPLACE FUNCTION public.update_project(p_project_id uuid, p_patch jsonb)
 RETURNS public.project
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller  uuid := public.current_user_id();
  v_project public.project;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'no session user — RPC requires authenticated caller'
      USING ERRCODE = '42501';
  END IF;

  IF NOT private.model_has_permission(p_project_id, 'edit:project_meta', v_caller) THEN
    RAISE EXCEPTION 'caller lacks permission to edit project %', p_project_id
      USING ERRCODE = '42501';
  END IF;

  IF p_patch ? 'name' AND length(trim(coalesce(p_patch->>'name', ''))) = 0 THEN
    RAISE EXCEPTION 'name cannot be empty' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'preparation'
     AND jsonb_typeof(p_patch->'preparation') <> 'null'
     AND (jsonb_typeof(p_patch->'preparation') <> 'object'
          OR jsonb_typeof(p_patch->'preparation'->'items') IS DISTINCT FROM 'array') THEN
    RAISE EXCEPTION 'preparation must be an object with an items array' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'outdoor' AND jsonb_typeof(p_patch->'outdoor') IS DISTINCT FROM 'boolean' THEN
    RAISE EXCEPTION 'outdoor must be a boolean' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'icon'
     AND jsonb_typeof(p_patch->'icon') NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'icon must be a string or null' USING ERRCODE = '22023';
  END IF;

  UPDATE public.project p SET
    name        = CASE WHEN p_patch ? 'name'        THEN trim(p_patch->>'name')                   ELSE p.name        END,
    description = CASE WHEN p_patch ? 'description' THEN NULLIF(trim(p_patch->>'description'), '') ELSE p.description END,
    accent      = CASE WHEN p_patch ? 'accent'      THEN NULLIF(trim(p_patch->>'accent'), '')     ELSE p.accent      END,
    initials    = CASE WHEN p_patch ? 'initials'    THEN NULLIF(trim(p_patch->>'initials'), '')   ELSE p.initials    END,
    icon        = CASE WHEN p_patch ? 'icon'        THEN NULLIF(trim(p_patch->>'icon'), '')       ELSE p.icon        END,
    outdoor     = CASE WHEN p_patch ? 'outdoor'     THEN (p_patch->>'outdoor')::boolean           ELSE p.outdoor     END,
    custom_fields = CASE
      WHEN NOT (p_patch ? 'preparation') THEN p.custom_fields
      WHEN jsonb_typeof(p_patch->'preparation') = 'null' THEN coalesce(p.custom_fields, '{}'::jsonb) - 'preparation'
      ELSE coalesce(p.custom_fields, '{}'::jsonb) || jsonb_build_object('preparation', p_patch->'preparation')
    END,
    updated_at  = now()
  WHERE p.id = p_project_id AND p.deleted_at IS NULL
  RETURNING * INTO v_project;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'project % not found', p_project_id USING ERRCODE = 'P0002';
  END IF;

  RETURN v_project;
END;
$function$;
