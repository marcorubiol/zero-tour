-- 236 · Brecha musical profunda (ADR-349 bloque 7; Marco, 2026-12-15).
--
-- Tres cosas, todas ADITIVAS (columnas con valor por defecto seguro, RPC
-- nuevas y dos RPC vivas redefinidas con su firma de siempre o con una firma
-- que sustituye a la anterior en el mismo paso, nunca una sobrecarga):
--
--   1. PROMOTOR / CONTRATANTE distinto de la sala.
--      `bolo.promoter_organization_id` → `workspace_organization`. Vive en el
--      BOLO y no en la función: el promotor es la otra parte del TRATO (un
--      bolo agrupa 1..N funciones, ADR-087), y la factura sale del bolo.
--      Visibilidad aprobada por Marco: el NOMBRE y el CONTACTO del promotor
--      los ve todo el equipo de la función en la hoja de ruta, también quien
--      no tiene `read:money` (técnicos, invitados). `bolo` entero es
--      `read:money` por RLS, y un invitado no lee el directorio de
--      organizaciones (limited-role.test), así que el equipo lo lee por
--      `get_performance_promoter(p_performance_id)` (SECURITY DEFINER): solo
--      nombre, ciudad, correo, teléfono y web, y solo a quien lee esa función
--      (la misma regla que la policy `performance_select`). Lo pone quien
--      edita la función (`set_performance_promoter`, `edit:performance`):
--      quién contrata no es dinero. En Cuentas, `create_invoice_from_bolo`
--      lo toma como pagador por defecto (antes que la organización de la
--      conversación), y `list_money_bolos` lo devuelve.
--
--   2. ACUERDOS A TAQUILLA + MERCH, 100 % dinero. Columnas en `bolo` (cuyo
--      SELECT ya es `read:money` por fila, sin excepción) y su escritura SOLO
--      por `update_bolo_deal` (`edit:money`), como el caché. `deal_type`:
--        fixed      → el importe es el caché (`fee_amount`), como hasta hoy;
--        box_office → % sobre la recaudación (bruta, o neta de gastos);
--        hybrid     → garantizado (`fee_amount`) + % a partir de un umbral,
--                     o el mayor de garantizado y %, sin umbral.
--      `private.bolo_deal_amount(bolo)` es la regla única en la base (espejo
--      exacto de `dealAmount` en `$lib/deal-math.ts`, con sus tests): la usa
--      la factura (`create_invoice_from_bolo` factura ESE importe y no el caché
--      a secas) y `list_money_bolos` (columna `deal_amount`). El merch se
--      desglosa aparte: suma al total liquidado en pantalla, nunca a la
--      factura al promotor.
--
--   3. RIDER TÉCNICO MUSICAL: Backline · Input list · Stage plot.
--      `project_rider_version` gana `backline` y `input_list` (jsonb, array,
--      `[]` por defecto: las versiones viejas quedan vacías) y
--      `stage_plot_path` / `stage_plot_name` (un fichero privado del espacio o
--      un enlace, con la misma regla que `file_url`). Las versiones siguen
--      siendo inmutables: se escriben al publicar. `publish_project_rider_version`
--      aprende los cuatro parámetros con DEFAULT: se BORRA la firma de 5 y se
--      crea la de 9 en la misma transacción (una sobrecarga haría responder
--      300 a PostgREST); quien llama con los 5 nombrados de antes sigue igual.
--      `performance.rider_overrides` (jsonb, nula): las variaciones de UNA
--      función (backline, input list, nota del stage plot) sin tocar el
--      maestro. Se lee como la función (grant por columnas, la trampa de
--      20260829120000) y se escribe como la función (`performance_update`,
--      `edit:performance`).
--
-- Orden de despliegue: la migración ANTES del código. El código nuevo lee las
-- columnas nuevas; el viejo las ignora (RPC con columnas de más al final).
--
-- Rollback (nada destruye datos previos):
--   DROP FUNCTION IF EXISTS public.update_bolo_deal(uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.get_performance_promoter(uuid);
--   DROP FUNCTION IF EXISTS public.set_performance_promoter(uuid, uuid);
--   `list_money_bolos` y `create_invoice_from_bolo` de 20261105110000 y
--   20261128200000; `publish_project_rider_version` de 20261201210000
--   (DROP de la firma de 9 antes);
--   DROP FUNCTION IF EXISTS private.bolo_deal_amount(public.bolo);
--   ALTER TABLE public.performance DROP COLUMN rider_overrides;
--   ALTER TABLE public.project_rider_version DROP COLUMN backline, DROP COLUMN input_list,
--     DROP COLUMN stage_plot_path, DROP COLUMN stage_plot_name;
--   ALTER TABLE public.bolo DROP COLUMN promoter_organization_id, DROP COLUMN deal_type,
--     DROP COLUMN box_office_split_pct, DROP COLUMN box_office_basis,
--     DROP COLUMN box_office_threshold, DROP COLUMN box_office_gross,
--     DROP COLUMN box_office_deductions, DROP COLUMN merch_amount;

-- ── 1 · bolo: promotor y acuerdo ─────────────────────────────────────────────
ALTER TABLE public.bolo
  ADD COLUMN promoter_organization_id uuid REFERENCES public.workspace_organization(id) ON DELETE SET NULL,
  ADD COLUMN deal_type text NOT NULL DEFAULT 'fixed',
  ADD COLUMN box_office_split_pct numeric(5,2),
  ADD COLUMN box_office_basis text NOT NULL DEFAULT 'net',
  ADD COLUMN box_office_threshold numeric(12,2),
  ADD COLUMN box_office_gross numeric(12,2),
  ADD COLUMN box_office_deductions numeric(12,2),
  ADD COLUMN merch_amount numeric(12,2),
  ADD CONSTRAINT bolo_deal_type_check CHECK (deal_type IN ('fixed', 'box_office', 'hybrid')),
  ADD CONSTRAINT bolo_box_office_split_pct_range CHECK (
    box_office_split_pct IS NULL OR (box_office_split_pct >= 0 AND box_office_split_pct <= 100)
  ),
  ADD CONSTRAINT bolo_box_office_basis_check CHECK (box_office_basis IN ('gross', 'net')),
  ADD CONSTRAINT bolo_box_office_threshold_range CHECK (box_office_threshold IS NULL OR box_office_threshold >= 0),
  ADD CONSTRAINT bolo_box_office_gross_range CHECK (box_office_gross IS NULL OR box_office_gross >= 0),
  ADD CONSTRAINT bolo_box_office_deductions_range CHECK (box_office_deductions IS NULL OR box_office_deductions >= 0),
  ADD CONSTRAINT bolo_merch_amount_range CHECK (merch_amount IS NULL OR merch_amount >= 0);

CREATE INDEX bolo_promoter_organization_id_idx
  ON public.bolo (promoter_organization_id) WHERE promoter_organization_id IS NOT NULL;

COMMENT ON COLUMN public.bolo.promoter_organization_id IS
  '236 (ADR-349 b7): who contracts the deal when it is not the venue (promoter). Name and contact readable by the performance team through get_performance_promoter; the default payer of the bolo''s invoice.';
COMMENT ON COLUMN public.bolo.deal_type IS
  '236: fixed (the fee), box_office (% of the door) or hybrid (guarantee = fee, plus % above a threshold, or the greater of both). read:money like the whole row; written by update_bolo_deal (edit:money).';
COMMENT ON COLUMN public.bolo.merch_amount IS
  '236: merchandising settled for the deal. Shown apart and added to the settled total; never part of the invoice to the promoter.';

-- ── 2 · la regla del importe (espejo de $lib/deal-math.ts) ──────────────────
CREATE FUNCTION private.bolo_deal_amount(b public.bolo)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH x AS (
    SELECT
      CASE
        WHEN b.box_office_gross IS NULL THEN NULL
        WHEN b.box_office_basis = 'gross' THEN b.box_office_gross
        ELSE greatest(0, b.box_office_gross - coalesce(b.box_office_deductions, 0))
      END AS base
  )
  SELECT CASE coalesce(b.deal_type, 'fixed')
    WHEN 'box_office' THEN
      CASE WHEN x.base IS NULL OR b.box_office_split_pct IS NULL THEN NULL
           ELSE round(x.base * b.box_office_split_pct / 100, 2) END
    WHEN 'hybrid' THEN
      CASE
        -- Sin recaudación aún: lo que se sabe es el garantizado.
        WHEN x.base IS NULL OR b.box_office_split_pct IS NULL THEN round(b.fee_amount, 2)
        WHEN coalesce(b.box_office_threshold, 0) > 0 THEN
          round(coalesce(b.fee_amount, 0) + greatest(0, x.base - b.box_office_threshold) * b.box_office_split_pct / 100, 2)
        ELSE round(greatest(coalesce(b.fee_amount, 0), x.base * b.box_office_split_pct / 100), 2)
      END
    ELSE b.fee_amount
  END
  FROM x;
$function$;

COMMENT ON FUNCTION private.bolo_deal_amount(public.bolo) IS
  '236: what the deal bills (merch apart): fixed = fee; box_office = base x pct; hybrid = guarantee + pct above threshold, or max(guarantee, base x pct). base = gross, or gross - deductions (>= 0). Mirror of dealAmount in $lib/deal-math.ts.';

REVOKE ALL ON FUNCTION private.bolo_deal_amount(public.bolo) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.bolo_deal_amount(public.bolo) TO authenticated, service_role;

-- ── 3 · update_bolo_deal (edit:money) ───────────────────────────────────────
-- Parche: solo cambian las claves presentes; null borra (salvo deal_type y
-- box_office_basis, que no son nulas). Las cotas las sujetan los CHECK de la
-- tabla (23514); aquí, los tipos (22023).
CREATE FUNCTION public.update_bolo_deal(p_bolo_id uuid, p_deal jsonb)
 RETURNS TABLE (
   id uuid,
   deal_type text,
   box_office_split_pct numeric,
   box_office_basis text,
   box_office_threshold numeric,
   box_office_gross numeric,
   box_office_deductions numeric,
   merch_amount numeric,
   deal_amount numeric
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_caller  uuid := public.current_user_id();
  v_project uuid;
  v_key     text;
  v_row     public.bolo;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_deal IS NULL OR jsonb_typeof(p_deal) <> 'object' THEN
    RAISE EXCEPTION 'deal must be a JSON object' USING ERRCODE = '22023';
  END IF;

  SELECT b.project_id INTO v_project
  FROM public.bolo b
  WHERE b.id = p_bolo_id AND b.deleted_at IS NULL;

  -- No existe y no puedes: la misma respuesta (nunca se confirma un bolo ajeno).
  IF v_project IS NULL OR NOT public.has_permission(v_project, 'edit:money') THEN
    RAISE EXCEPTION 'edit:money required' USING ERRCODE = '42501';
  END IF;

  FOR v_key IN SELECT jsonb_object_keys(p_deal) LOOP
    IF v_key NOT IN ('deal_type', 'box_office_split_pct', 'box_office_basis', 'box_office_threshold',
                     'box_office_gross', 'box_office_deductions', 'merch_amount') THEN
      RAISE EXCEPTION 'unknown deal field %', v_key USING ERRCODE = '22023';
    END IF;
    IF v_key IN ('deal_type', 'box_office_basis') THEN
      IF jsonb_typeof(p_deal -> v_key) IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION '% must be a string', v_key USING ERRCODE = '22023';
      END IF;
    ELSIF jsonb_typeof(p_deal -> v_key) NOT IN ('number', 'null') THEN
      RAISE EXCEPTION '% must be a number or null', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;

  UPDATE public.bolo b SET
    deal_type             = CASE WHEN p_deal ? 'deal_type'             THEN p_deal ->> 'deal_type'                        ELSE b.deal_type             END,
    box_office_split_pct  = CASE WHEN p_deal ? 'box_office_split_pct'  THEN (p_deal ->> 'box_office_split_pct')::numeric  ELSE b.box_office_split_pct  END,
    box_office_basis      = CASE WHEN p_deal ? 'box_office_basis'      THEN p_deal ->> 'box_office_basis'                 ELSE b.box_office_basis      END,
    box_office_threshold  = CASE WHEN p_deal ? 'box_office_threshold'  THEN (p_deal ->> 'box_office_threshold')::numeric  ELSE b.box_office_threshold  END,
    box_office_gross      = CASE WHEN p_deal ? 'box_office_gross'      THEN (p_deal ->> 'box_office_gross')::numeric      ELSE b.box_office_gross      END,
    box_office_deductions = CASE WHEN p_deal ? 'box_office_deductions' THEN (p_deal ->> 'box_office_deductions')::numeric ELSE b.box_office_deductions END,
    merch_amount          = CASE WHEN p_deal ? 'merch_amount'          THEN (p_deal ->> 'merch_amount')::numeric          ELSE b.merch_amount          END
  WHERE b.id = p_bolo_id AND b.deleted_at IS NULL
  RETURNING b.* INTO v_row;

  RETURN QUERY SELECT
    v_row.id, v_row.deal_type, v_row.box_office_split_pct, v_row.box_office_basis,
    v_row.box_office_threshold, v_row.box_office_gross, v_row.box_office_deductions,
    v_row.merch_amount, private.bolo_deal_amount(v_row);
END;
$function$;

COMMENT ON FUNCTION public.update_bolo_deal(uuid, jsonb) IS
  '236: patch a bolo''s deal terms (box office %, basis, threshold, gross, deductions, merch). edit:money; 42501 for a bolo that does not exist or is not the caller''s to edit.';

REVOKE ALL ON FUNCTION public.update_bolo_deal(uuid, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.update_bolo_deal(uuid, jsonb) TO authenticated;

-- ── 4 · el promotor, para el equipo de la función ───────────────────────────
-- Lee: quien lee la función (la policy `performance_select`: read:performance
-- en su proyecto, o la cadena de bolo/función). Devuelve solo el nombre y el
-- contacto público de la organización; nunca el caché, ni el trato, ni el id
-- del bolo. Vacío si no hay promotor o no se puede leer la función.
CREATE FUNCTION public.get_performance_promoter(p_performance_id uuid)
 RETURNS TABLE (
   organization_id uuid,
   name text,
   city text,
   email text,
   phone text,
   website text
 )
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_project uuid;
  v_bolo    uuid;
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT pf.project_id, pf.bolo_id INTO v_project, v_bolo
  FROM public.performance pf
  WHERE pf.id = p_performance_id AND pf.deleted_at IS NULL;

  IF v_project IS NULL OR v_bolo IS NULL THEN
    RETURN;
  END IF;
  IF NOT (
    public.has_permission(v_project, 'read:performance')
    OR private.performance_readable_through_chain_by_caller(p_performance_id)
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
    -- `email` is citext: cast to the declared text (RETURN QUERY matches types).
    SELECT o.id, o.name, o.city, o.email::text, o.phone, o.website
    FROM public.bolo b
    JOIN public.workspace_organization o
      ON o.id = b.promoter_organization_id
     AND o.workspace_id = b.workspace_id
     AND o.deleted_at IS NULL
    WHERE b.id = v_bolo AND b.deleted_at IS NULL;
END;
$function$;

COMMENT ON FUNCTION public.get_performance_promoter(uuid) IS
  '236: the promoter (name and public contact) of the deal a performance belongs to, for whoever reads that performance, with or without read:money. Never money.';

REVOKE ALL ON FUNCTION public.get_performance_promoter(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_performance_promoter(uuid) TO authenticated;

-- Escribe: quien edita la función (`edit:performance`), sobre el bolo de esa
-- función. La organización tiene que ser del mismo espacio; null lo quita.
CREATE FUNCTION public.set_performance_promoter(p_performance_id uuid, p_organization_id uuid)
 RETURNS TABLE (
   organization_id uuid,
   name text,
   city text,
   email text,
   phone text,
   website text
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
#variable_conflict use_column
DECLARE
  v_project   uuid;
  v_workspace uuid;
  v_bolo      uuid;
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT pf.project_id, pf.workspace_id, pf.bolo_id INTO v_project, v_workspace, v_bolo
  FROM public.performance pf
  WHERE pf.id = p_performance_id AND pf.deleted_at IS NULL;

  IF v_project IS NULL OR NOT public.has_permission(v_project, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required' USING ERRCODE = '42501';
  END IF;
  IF v_bolo IS NULL THEN
    RAISE EXCEPTION 'the performance has no bolo' USING ERRCODE = 'P0002';
  END IF;
  IF p_organization_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.workspace_organization o
    WHERE o.id = p_organization_id AND o.workspace_id = v_workspace AND o.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'organization is not in the performance workspace' USING ERRCODE = '42501';
  END IF;

  UPDATE public.bolo b
  SET promoter_organization_id = p_organization_id
  WHERE b.id = v_bolo AND b.deleted_at IS NULL;

  RETURN QUERY SELECT * FROM public.get_performance_promoter(p_performance_id);
END;
$function$;

COMMENT ON FUNCTION public.set_performance_promoter(uuid, uuid) IS
  '236: set (or clear, null) the promoter of the deal a performance belongs to. edit:performance (who contracts is not money); the organization must be of the same workspace.';

REVOKE ALL ON FUNCTION public.set_performance_promoter(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_performance_promoter(uuid, uuid) TO authenticated;

-- ── 5 · list_money_bolos: promotor, acuerdo e importe ───────────────────────
-- Cuerpo vivo de 20261105110000; solo se añaden columnas al final (cambia el
-- tipo de retorno: DROP + CREATE con sus grants). Quién llama, con
-- `public.current_user_id()` (ADR-318) en vez de `auth.uid()`.
DROP FUNCTION public.list_money_bolos(uuid[], uuid[], uuid[], date, date, integer);

CREATE FUNCTION public.list_money_bolos(
  p_project_ids uuid[] DEFAULT NULL,
  p_workspace_ids uuid[] DEFAULT NULL,
  p_line_ids uuid[] DEFAULT NULL,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_limit integer DEFAULT 200
) RETURNS TABLE (
  id uuid,
  project_id uuid,
  line_id uuid,
  conversation_id uuid,
  venue_name text,
  city text,
  country character(2),
  fee_amount numeric,
  fee_currency character(3),
  status public.performance_status,
  project jsonb,
  collected numeric,
  function_count integer,
  first_performed_at date,
  last_performed_at date,
  contract_sent_at timestamptz,
  contract_signed_at timestamptz,
  created_at timestamptz,
  confirmed_at timestamptz,
  promoter_organization_id uuid,
  promoter jsonb,
  deal_type text,
  box_office_split_pct numeric,
  box_office_basis text,
  box_office_threshold numeric,
  box_office_gross numeric,
  box_office_deductions numeric,
  merch_amount numeric,
  deal_amount numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_projects uuid[];
BEGIN
  IF public.current_user_id() IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'limit must be between 1 and 500' USING ERRCODE = '22023';
  END IF;

  v_projects := public.accessible_project_ids('read:money');

  RETURN QUERY
  SELECT b.id,
         b.project_id,
         b.line_id,
         b.conversation_id,
         b.venue_name,
         b.city,
         b.country,
         b.fee_amount,
         b.fee_currency,
         b.status,
         jsonb_build_object(
           'id', p.id,
           'slug', p.slug,
           'name', p.name,
           'accent', p.accent,
           'workspace_id', p.workspace_id
         ) AS project,
         coalesce((
           SELECT sum(pay.amount)
           FROM public.payment pay
           WHERE pay.deleted_at IS NULL
             AND (
               pay.bolo_id = b.id
               -- Invoice-linked only when the payment carries NO direct anchor,
               -- so a payment is counted once (never via both anchor and invoice).
               OR (pay.bolo_id IS NULL AND pay.invoice_id IN (
                 SELECT il.invoice_id
                 FROM public.invoice_line il
                 JOIN public.invoice iv ON iv.id = il.invoice_id AND iv.deleted_at IS NULL
                 WHERE il.bolo_id IS NOT NULL
                 GROUP BY il.invoice_id
                 HAVING bool_and(il.bolo_id = b.id)
               ))
             )
         ), 0) AS collected,
         fx.function_count::integer,
         fx.first_performed_at,
         fx.last_performed_at,
         b.contract_sent_at,
         b.contract_signed_at,
         b.created_at,
         b.confirmed_at,
         b.promoter_organization_id,
         (
           SELECT jsonb_build_object('id', o.id, 'slug', o.slug, 'name', o.name)
           FROM public.workspace_organization o
           WHERE o.id = b.promoter_organization_id
             AND o.workspace_id = b.workspace_id
             AND o.deleted_at IS NULL
         ) AS promoter,
         b.deal_type,
         b.box_office_split_pct,
         b.box_office_basis,
         b.box_office_threshold,
         b.box_office_gross,
         b.box_office_deductions,
         b.merch_amount,
         private.bolo_deal_amount(b) AS deal_amount
  FROM public.bolo b
  JOIN public.project p ON p.id = b.project_id AND p.deleted_at IS NULL
  LEFT JOIN LATERAL (
    -- A cancelled function is not the bolo's date: it neither decides the
    -- season nor makes the deal «por facturar». The first live function
    -- decides the season; the last live one, when the deal is performed and
    -- can be invoiced. A bolo whose functions are ALL cancelled keeps its
    -- first and last dates, so it still has a season.
    SELECT count(*) FILTER (WHERE pf.status <> 'cancelled') AS function_count,
           coalesce(
             min(pf.performed_at) FILTER (WHERE pf.status <> 'cancelled'),
             min(pf.performed_at)
           ) AS first_performed_at,
           coalesce(
             max(pf.performed_at) FILTER (WHERE pf.status <> 'cancelled'),
             max(pf.performed_at)
           ) AS last_performed_at
    FROM public.performance pf
    WHERE pf.bolo_id = b.id AND pf.deleted_at IS NULL
  ) fx ON true
  WHERE b.deleted_at IS NULL
    AND b.project_id = ANY (v_projects)
    AND (
      (coalesce(cardinality(p_project_ids), 0) = 0 AND coalesce(cardinality(p_workspace_ids), 0) = 0)
      OR b.project_id = ANY (coalesce(p_project_ids, '{}'::uuid[]))
      OR b.workspace_id = ANY (coalesce(p_workspace_ids, '{}'::uuid[]))
    )
    AND (
      coalesce(cardinality(p_line_ids), 0) = 0
      OR b.line_id = ANY (p_line_ids)
    )
    AND (p_from IS NULL OR fx.first_performed_at >= p_from)
    AND (p_to IS NULL OR fx.first_performed_at <= p_to)
  ORDER BY fx.first_performed_at ASC NULLS LAST, b.created_at ASC
  LIMIT p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.list_money_bolos(
  uuid[], uuid[], uuid[], date, date, integer
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.list_money_bolos(
  uuid[], uuid[], uuid[], date, date, integer
) TO authenticated;

-- ── 6 · create_invoice_from_bolo: importe del trato y promotor ──────────────
-- Cuerpo vivo de 20261128200000, MISMA firma (otra sería una sobrecarga).
-- Dos cambios: el subtotal es `private.bolo_deal_amount` (en un trato fijo,
-- el caché, como siempre) y el pagador por defecto es el promotor del bolo
-- antes que la organización de la conversación. Y quién llama, con
-- `public.current_user_id()` (ADR-318).
CREATE OR REPLACE FUNCTION public.create_invoice_from_bolo(p_bolo_id uuid, p_tax_lines jsonb DEFAULT '[]'::jsonb, p_number text DEFAULT NULL::text, p_due_on date DEFAULT NULL::date, p_notes text DEFAULT NULL::text, p_expected_on date DEFAULT NULL::date, p_payment_condition text DEFAULT NULL::text, p_doc_type text DEFAULT NULL::text, p_payer_fiscal_identity_id uuid DEFAULT NULL::uuid, p_country text DEFAULT NULL::text, p_payer_organization_id uuid DEFAULT NULL::uuid)
 RETURNS invoice
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller uuid := public.current_user_id();
  v_bolo public.bolo;
  v_ws public.workspace;
  v_project_name text;
  v_first_date date;
  v_inferred_org uuid;
  v_payer_org uuid;
  v_payer_fi uuid;
  v_doc_type text;
  v_country text;
  v_subtotal numeric;
  v_total numeric;
  v_desc text;
  v_invoice public.invoice;
  v_elem jsonb;
  v_label text;
  v_kind text;
  v_rate numeric;
  v_reason text;
  v_amount numeric;
  v_ordinal integer := 0;
  v_tax_rows jsonb := '[]'::jsonb;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(coalesce(p_tax_lines, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'tax_lines must be a JSON array' USING ERRCODE = '22023';
  END IF;
  IF p_country IS NOT NULL AND upper(btrim(p_country)) !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'country must be an ISO alpha-2 code' USING ERRCODE = '22023';
  END IF;
  IF p_payment_condition IS NOT NULL AND length(p_payment_condition) > 2000 THEN
    RAISE EXCEPTION 'payment_condition is too long' USING ERRCODE = '22023';
  END IF;
  IF p_doc_type IS NOT NULL AND p_doc_type NOT IN ('factura', 'proforma') THEN
    RAISE EXCEPTION 'doc_type must be factura or proforma' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_bolo
  FROM public.bolo
  WHERE id = p_bolo_id AND deleted_at IS NULL;

  IF v_bolo.id IS NULL THEN
    RAISE EXCEPTION 'bolo not found' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_permission(v_bolo.project_id, 'edit:money') THEN
    RAISE EXCEPTION 'edit:money required' USING ERRCODE = '42501';
  END IF;
  -- 236: what the deal bills (the fee in a fixed deal, as always).
  v_subtotal := private.bolo_deal_amount(v_bolo);
  IF v_subtotal IS NULL THEN
    IF coalesce(v_bolo.deal_type, 'fixed') = 'fixed' THEN
      RAISE EXCEPTION 'bolo has no fee: set the fee first' USING ERRCODE = '22023';
    END IF;
    RAISE EXCEPTION 'bolo has no amount yet: record the box office first' USING ERRCODE = '22023';
  END IF;
  IF p_expected_on IS NOT NULL AND p_expected_on < CURRENT_DATE THEN
    RAISE EXCEPTION 'expected_on cannot precede issued_on' USING ERRCODE = '22023';
  END IF;

  IF p_payer_organization_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.workspace_organization o
    WHERE o.workspace_id = v_bolo.workspace_id
      AND o.id = p_payer_organization_id
      AND o.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'payer organization is not in the bolo workspace' USING ERRCODE = '42501';
  END IF;

  IF p_payer_fiscal_identity_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.fiscal_identity fi
    WHERE fi.id = p_payer_fiscal_identity_id
      AND fi.workspace_id = v_bolo.workspace_id
      AND fi.kind = 'receiver'
      AND fi.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'receiver fiscal identity is not a workspace receiver' USING ERRCODE = '42501';
  END IF;

  -- doc_type: explicit param wins; else derive from the workspace invoicing_mode
  -- (interno → proforma, legal/off → factura).
  SELECT * INTO v_ws FROM public.workspace WHERE id = v_bolo.workspace_id;
  v_doc_type := coalesce(
    p_doc_type,
    CASE WHEN v_ws.settings->>'invoicing_mode' = 'interno' THEN 'proforma' ELSE 'factura' END
  );

  -- country: the tax regime this document is snapshotted under. The app passes
  -- the resolved regime; fall back to the bolo's, then the workspace's.
  v_country := upper(nullif(btrim(coalesce(p_country, v_bolo.country, v_ws.country, '')), ''));

  SELECT name INTO v_project_name FROM public.project WHERE id = v_bolo.project_id;

  -- The deal may span several functions; date the line by the earliest one.
  SELECT min(pf.performed_at) INTO v_first_date
  FROM public.performance pf
  WHERE pf.bolo_id = v_bolo.id AND pf.deleted_at IS NULL;

  -- ADR-099 §4: nothing is inferred from someone else's private conversation.
  -- The same criterion as the conversation_select policy.
  SELECT organization_id INTO v_inferred_org
  FROM public.conversation
  WHERE id = v_bolo.conversation_id AND deleted_at IS NULL
    AND (private_to IS NULL OR private_to = v_caller);

  -- ADR-102 decision 5: the payer is the organization. 236: the deal's
  -- promoter, when there is one, before the conversation's organization.
  v_payer_org := coalesce(p_payer_organization_id, v_bolo.promoter_organization_id, v_inferred_org);
  IF v_payer_org IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.workspace_organization o
    WHERE o.workspace_id = v_bolo.workspace_id AND o.id = v_payer_org AND o.deleted_at IS NULL
  ) THEN
    v_payer_org := NULL;
  END IF;

  -- Explicit receiver wins; else the organization's own, if still live.
  v_payer_fi := p_payer_fiscal_identity_id;
  IF v_payer_fi IS NULL AND v_payer_org IS NOT NULL THEN
    SELECT fi.id INTO v_payer_fi
    FROM public.workspace_organization o
    JOIN public.fiscal_identity fi
      ON fi.id = o.fiscal_identity_id
     AND fi.workspace_id = o.workspace_id
     AND fi.kind = 'receiver'
     AND fi.deleted_at IS NULL
    WHERE o.id = v_payer_org;
  END IF;

  v_total := v_subtotal;

  -- Validate + compute each generic tax line. The per-country preset (app layer)
  -- decided which lines apply; the core just signs each and sums the total.
  FOR v_elem IN SELECT value FROM jsonb_array_elements(coalesce(p_tax_lines, '[]'::jsonb))
  LOOP
    v_label  := btrim(coalesce(v_elem->>'label', ''));
    v_kind   := coalesce(v_elem->>'kind', '');
    v_rate   := coalesce((v_elem->>'rate_pct')::numeric, 0);
    v_reason := nullif(btrim(coalesce(v_elem->>'exempt_reason', '')), '');

    IF v_label = '' THEN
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
      WHEN 'add'      THEN round(v_subtotal * v_rate / 100, 2)
      WHEN 'withhold' THEN -round(v_subtotal * v_rate / 100, 2)
      ELSE 0
    END;
    v_total := v_total + v_amount;

    v_tax_rows := v_tax_rows || jsonb_build_object(
      'label', v_label, 'kind', v_kind, 'rate_pct', v_rate,
      'base_amount', v_subtotal, 'amount', v_amount,
      'exempt_reason', v_reason, 'ordinal', v_ordinal
    );
    v_ordinal := v_ordinal + 1;
  END LOOP;

  v_desc := concat_ws(
    ' · ',
    coalesce(v_project_name, 'Performance'),
    nullif(concat_ws(', ', v_bolo.venue_name, v_bolo.city), ''),
    to_char(v_first_date, 'DD/MM/YYYY')
  );

  INSERT INTO public.invoice (
    workspace_id, project_id, number, due_on, expected_on, payment_condition,
    status, doc_type, country, subtotal, total,
    currency, payer_organization_id, payer_fiscal_identity_id, notes, created_by
  ) VALUES (
    v_bolo.workspace_id,
    v_bolo.project_id,
    nullif(btrim(coalesce(p_number, '')), ''),
    p_due_on,
    p_expected_on,
    nullif(btrim(coalesce(p_payment_condition, '')), ''),
    'draft',
    v_doc_type,
    v_country,
    v_subtotal,
    v_total,
    coalesce(v_bolo.fee_currency, 'EUR'),
    v_payer_org,
    v_payer_fi,
    nullif(btrim(coalesce(p_notes, '')), ''),
    v_caller
  ) RETURNING * INTO v_invoice;

  INSERT INTO public.invoice_line (
    workspace_id, invoice_id, bolo_id, description, quantity, unit_amount
  ) VALUES (
    v_bolo.workspace_id, v_invoice.id, v_bolo.id, v_desc, 1, v_subtotal
  );

  INSERT INTO public.invoice_tax_line (
    workspace_id, invoice_id, label, kind, rate_pct, base_amount, amount, exempt_reason, ordinal
  )
  SELECT
    v_bolo.workspace_id, v_invoice.id,
    e->>'label', e->>'kind', (e->>'rate_pct')::numeric,
    (e->>'base_amount')::numeric, (e->>'amount')::numeric,
    e->>'exempt_reason', (e->>'ordinal')::integer
  FROM jsonb_array_elements(v_tax_rows) AS e;

  RETURN v_invoice;
END;
$function$
;

-- ── 7 · rider maestro: backline, input list y stage plot ────────────────────
ALTER TABLE public.project_rider_version
  ADD COLUMN backline jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN input_list jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN stage_plot_path text,
  ADD COLUMN stage_plot_name text,
  ADD CONSTRAINT project_rider_version_backline_shape CHECK (
    jsonb_typeof(backline) = 'array' AND jsonb_array_length(backline) <= 200 AND octet_length(backline::text) <= 65536
  ),
  ADD CONSTRAINT project_rider_version_input_list_shape CHECK (
    jsonb_typeof(input_list) = 'array' AND jsonb_array_length(input_list) <= 200 AND octet_length(input_list::text) <= 65536
  ),
  ADD CONSTRAINT project_rider_version_stage_plot_path_len CHECK (stage_plot_path IS NULL OR length(stage_plot_path) <= 2048),
  ADD CONSTRAINT project_rider_version_stage_plot_name_len CHECK (stage_plot_name IS NULL OR length(stage_plot_name) <= 200);

COMMENT ON COLUMN public.project_rider_version.backline IS
  '236: backline of this rider version: [{category, item, provided_by: band|venue, notes}]. Validated in $lib/rider-tech.ts; immutable with its version.';
COMMENT ON COLUMN public.project_rider_version.input_list IS
  '236: input list of this rider version: [{channel, source, mic, insert, phantom, monitor, notes}]. Validated in $lib/rider-tech.ts.';
COMMENT ON COLUMN public.project_rider_version.stage_plot_path IS
  '236: the stage plot: an http(s) link or a private file of this workspace (same rule and same one-show ownership as file_url).';

-- El SELECT de `project_rider_version` es de tabla (read:performance por
-- fila): las columnas nuevas se leen donde se lee la versión, sin grant aparte.

DROP FUNCTION public.publish_project_rider_version(uuid, text, text, text, text);

CREATE FUNCTION public.publish_project_rider_version(
  p_project_id      uuid,
  p_title           text,
  p_summary         text DEFAULT NULL,
  p_file_url        text DEFAULT NULL,
  p_change_note     text DEFAULT NULL,
  p_backline        jsonb DEFAULT '[]'::jsonb,
  p_input_list      jsonb DEFAULT '[]'::jsonb,
  p_stage_plot_path text DEFAULT NULL,
  p_stage_plot_name text DEFAULT NULL
)
 RETURNS public.project_rider_version
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller    uuid := public.current_user_id();
  v_workspace uuid;
  v_title     text := NULLIF(btrim(p_title), '');
  v_file      text := NULLIF(btrim(p_file_url), '');
  v_plot      text := NULLIF(btrim(p_stage_plot_path), '');
  v_plot_name text := NULLIF(btrim(p_stage_plot_name), '');
  v_path      text;
  v_next      integer;
  v_row       public.project_rider_version;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = '42501';
  END IF;

  -- La fila del proyecto es el cerrojo: dos publicaciones a la vez esperan
  -- una a la otra y nunca numeran la misma versión.
  SELECT workspace_id INTO v_workspace
  FROM public.project
  WHERE id = p_project_id AND deleted_at IS NULL
  FOR UPDATE;

  IF v_workspace IS NULL OR NOT public.has_permission(p_project_id, 'edit:performance') THEN
    RAISE EXCEPTION 'edit:performance required to publish a rider' USING ERRCODE = '42501';
  END IF;
  IF v_title IS NULL OR length(v_title) > 200 THEN
    RAISE EXCEPTION 'title is required (1-200 characters)' USING ERRCODE = '22023';
  END IF;
  IF NOT private.rider_file_url_ok(v_file, v_workspace) THEN
    RAISE EXCEPTION 'file_url must be an http(s) link or a file of this workspace' USING ERRCODE = '22023';
  END IF;
  IF NOT private.rider_file_url_ok(v_plot, v_workspace) THEN
    RAISE EXCEPTION 'stage_plot_path must be an http(s) link or a file of this workspace' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(coalesce(p_backline, '[]'::jsonb)) <> 'array'
     OR jsonb_typeof(coalesce(p_input_list, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'backline and input_list must be JSON arrays' USING ERRCODE = '22023';
  END IF;

  -- Un fichero privado es del espectáculo que lo cuelga (rider o stage plot).
  -- El nombre es el hash del contenido, así que una ruta conocida de otro
  -- espectáculo del espacio no se puede volver a colgar aquí: lo leería quien
  -- lee ESTE rider. Se rechaza si otro espectáculo la tiene como rider o
  -- stage plot, o como material (vivo o borrado) sin que este espectáculo
  -- tenga un material vivo con ella. El Worker comprueba además que quien
  -- publica la subió o ya la puede leer (`canUseRiderFile`).
  FOREACH v_path IN ARRAY ARRAY[v_file, v_plot] LOOP
    CONTINUE WHEN v_path IS NULL OR v_path NOT LIKE '/api/files/%';
    IF EXISTS (
      SELECT 1 FROM public.project_rider_version r
      WHERE (r.file_url = v_path OR r.stage_plot_path = v_path) AND r.project_id <> p_project_id
    ) THEN
      RAISE EXCEPTION 'file belongs to another show' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.asset_version a
      WHERE a.url = v_path
        AND private.project_id_of_asset_version(a.project_id, a.line_id, a.performance_id) IS DISTINCT FROM p_project_id
    ) AND NOT EXISTS (
      SELECT 1 FROM public.asset_version a
      WHERE a.url = v_path
        AND a.deleted_at IS NULL
        AND private.project_id_of_asset_version(a.project_id, a.line_id, a.performance_id) = p_project_id
    ) THEN
      RAISE EXCEPTION 'file belongs to another show' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  SELECT COALESCE(MAX(version), 0) + 1 INTO v_next
  FROM public.project_rider_version
  WHERE project_id = p_project_id;

  INSERT INTO public.project_rider_version (
    workspace_id, project_id, version, title, summary, file_url, change_note, created_by,
    backline, input_list, stage_plot_path, stage_plot_name
  ) VALUES (
    v_workspace, p_project_id, v_next, v_title,
    NULLIF(btrim(p_summary), ''), v_file, NULLIF(btrim(p_change_note), ''), v_caller,
    coalesce(p_backline, '[]'::jsonb), coalesce(p_input_list, '[]'::jsonb),
    v_plot, CASE WHEN v_plot IS NULL THEN NULL ELSE left(v_plot_name, 200) END
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_project_rider_version(uuid, text, text, text, text, jsonb, jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_project_rider_version(uuid, text, text, text, text, jsonb, jsonb, text, text) TO authenticated, service_role;

-- ── 8 · performance.rider_overrides ─────────────────────────────────────────
ALTER TABLE public.performance
  ADD COLUMN rider_overrides jsonb,
  ADD CONSTRAINT performance_rider_overrides_shape CHECK (
    rider_overrides IS NULL
    OR (jsonb_typeof(rider_overrides) = 'object' AND octet_length(rider_overrides::text) <= 65536)
  );

COMMENT ON COLUMN public.performance.rider_overrides IS
  '236: this performance''s variations of the master rider ({backline?, input_list?, stage_plot_note?}); a present list replaces the master''s for this gig only. NULL = as the master. Read like the performance, written like it (edit:performance).';

-- Lectura por columnas (20260720172431, la trampa de 20260829120000): una
-- columna que no se nombra aquí no existe para PostgREST.
GRANT SELECT (rider_overrides) ON public.performance TO authenticated;
