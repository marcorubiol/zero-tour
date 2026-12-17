-- ── Project mark modes (Icon · Monogram · Custom logo, 2026-12-17) ──────────
-- Adds three nullable, additive columns to `public.project` so every show can
-- choose between:
--   1. `icon`     (default when mark_mode IS NULL) — curated geometric icon
--   2. `monogram` — 1–3 letters (`project.initials` or auto-derived)
--   3. `logo`     — custom uploaded image (`project.mark_url` in R2, served
--                   via `/m/pr/<id>/mark/<sha>-<w>x<h>.png`) with `mark_style`
--                   either `original` (on clean paper) or `silhouette` (white
--                   mask on the show's accent).
--
-- Additive only — no data deleted, existing rows stay NULL (= icon mode).
-- Also extends `public.update_project(uuid, jsonb)` and the two JSON
-- projections that carry `project.icon` (`get_public_roadsheet`,
-- `list_money_bolos`).
--
-- Rollback:
--   1. Restore `public.get_public_roadsheet(text)` and
--      `public.list_money_bolos(uuid[],uuid[],uuid[],date,date,integer)` by
--      removing `'mark_mode'`, `'mark_url'`, `'mark_style'` from their JSON
--      objects.
--   2. Restore `public.update_project(uuid, jsonb)` from
--      `supabase/migrations/20261215200000_project_icon.sql`.
--   3. ALTER TABLE public.project
--        DROP CONSTRAINT IF EXISTS project_mark_mode_check,
--        DROP CONSTRAINT IF EXISTS project_mark_style_check,
--        DROP CONSTRAINT IF EXISTS project_mark_url_own;
--   4. ALTER TABLE public.project
--        DROP COLUMN IF EXISTS mark_mode,
--        DROP COLUMN IF EXISTS mark_url,
--        DROP COLUMN IF EXISTS mark_style;

ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS mark_mode  text,
  ADD COLUMN IF NOT EXISTS mark_url   text,
  ADD COLUMN IF NOT EXISTS mark_style text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_mark_mode_check' AND conrelid = 'public.project'::regclass
  ) THEN
    ALTER TABLE public.project
      ADD CONSTRAINT project_mark_mode_check CHECK (
        mark_mode IS NULL OR mark_mode IN ('icon', 'monogram', 'logo')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_mark_style_check' AND conrelid = 'public.project'::regclass
  ) THEN
    ALTER TABLE public.project
      ADD CONSTRAINT project_mark_style_check CHECK (
        mark_style IS NULL OR mark_style IN ('original', 'silhouette')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'project_mark_url_own' AND conrelid = 'public.project'::regclass
  ) THEN
    ALTER TABLE public.project
      ADD CONSTRAINT project_mark_url_own CHECK (
        mark_url IS NULL
        OR mark_url ~ ('^/m/pr/' || id::text || '/mark/[0-9a-f]{32}-[0-9]{1,5}x[0-9]{1,5}\.(png|jpg)$')
      );
  END IF;
END $$;

COMMENT ON COLUMN public.project.mark_mode IS
  'How the show identity tile is drawn: icon (default when NULL), monogram, or logo.';
COMMENT ON COLUMN public.project.mark_url IS
  'Custom show logo path in public R2 (/m/pr/<id>/mark/<sha>-<w>x<h>.png). NULL = none uploaded.';
COMMENT ON COLUMN public.project.mark_style IS
  'Rendering style for custom show logo: original (on paper, default when NULL) or silhouette (white mask over accent).';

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

  IF p_patch ? 'mark_mode'
     AND jsonb_typeof(p_patch->'mark_mode') NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'mark_mode must be a string or null' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'mark_url'
     AND jsonb_typeof(p_patch->'mark_url') NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'mark_url must be a string or null' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'mark_style'
     AND jsonb_typeof(p_patch->'mark_style') NOT IN ('null', 'string') THEN
    RAISE EXCEPTION 'mark_style must be a string or null' USING ERRCODE = '22023';
  END IF;

  UPDATE public.project p SET
    name        = CASE WHEN p_patch ? 'name'        THEN trim(p_patch->>'name')                   ELSE p.name        END,
    description = CASE WHEN p_patch ? 'description' THEN NULLIF(trim(p_patch->>'description'), '') ELSE p.description END,
    accent      = CASE WHEN p_patch ? 'accent'      THEN NULLIF(trim(p_patch->>'accent'), '')     ELSE p.accent      END,
    initials    = CASE WHEN p_patch ? 'initials'    THEN NULLIF(trim(p_patch->>'initials'), '')   ELSE p.initials    END,
    icon        = CASE WHEN p_patch ? 'icon'        THEN NULLIF(trim(p_patch->>'icon'), '')       ELSE p.icon        END,
    mark_mode   = CASE WHEN p_patch ? 'mark_mode'   THEN NULLIF(trim(p_patch->>'mark_mode'), '')  ELSE p.mark_mode   END,
    mark_url    = CASE WHEN p_patch ? 'mark_url'    THEN NULLIF(trim(p_patch->>'mark_url'), '')   ELSE p.mark_url    END,
    mark_style  = CASE WHEN p_patch ? 'mark_style'  THEN NULLIF(trim(p_patch->>'mark_style'), '') ELSE p.mark_style  END,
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

-- Carry mark_mode / mark_url / mark_style alongside icon in the two JSON projections.
DO $migration$
DECLARE
  target regprocedure;
  fragment text;
  replacement text;
  definition text;
BEGIN
  FOR target, fragment, replacement IN VALUES
    ('public.get_public_roadsheet(text)'::regprocedure,
     $old$'icon', pr.icon)$old$,
     $new$'icon', pr.icon, 'mark_mode', pr.mark_mode, 'mark_url', pr.mark_url, 'mark_style', pr.mark_style)$new$),
    ('public.list_money_bolos(uuid[],uuid[],uuid[],date,date,integer)'::regprocedure,
     $old$'icon', p.icon,$old$,
     $new$'icon', p.icon, 'mark_mode', p.mark_mode, 'mark_url', p.mark_url, 'mark_style', p.mark_style,$new$)
  LOOP
    definition := pg_get_functiondef(target);
    IF cardinality(string_to_array(definition, fragment)) <> 2 THEN
      RAISE EXCEPTION 'Unexpected project projection in %', target;
    END IF;
    EXECUTE replace(definition, fragment, replacement);
  END LOOP;
END
$migration$;
