-- Carry the stored project icon alongside its slug in the two JSON projections.
-- The wall projection has no slug and stays untouched (ADR-329). Keep the
-- existing signatures, permissions and role filters. Fail on unexpected drift.
DO $migration$
DECLARE
  target regprocedure;
  fragment text;
  replacement text;
  definition text;
BEGIN
  FOR target, fragment, replacement IN VALUES
    ('public.get_public_roadsheet(text)'::regprocedure,
     $old$'slug', pr.slug)$old$, $new$'slug', pr.slug, 'icon', pr.icon)$new$),
    ('public.list_money_bolos(uuid[],uuid[],uuid[],date,date,integer)'::regprocedure,
     $old$'accent', p.accent,$old$, $new$'accent', p.accent, 'icon', p.icon,$new$)
  LOOP
    definition := pg_get_functiondef(target);
    IF cardinality(string_to_array(definition, fragment)) <> 2 THEN
      RAISE EXCEPTION 'Unexpected project projection in %', target;
    END IF;
    EXECUTE replace(definition, fragment, replacement);
  END LOOP;
END
$migration$;
