-- NAMES FOR THE SWEEP'S PHOTOGRAPHS (Marco, 19-12: «quitar el ZZZ, no me deja
-- verlo bien»).
--
-- The fixtures name everything «ZZZ …» so a spec can find and sweep its own
-- rows, and that mark is what the E2E looks up: it stays in `staging.sql`,
-- `playwright-difusion.sql` and `playwright-e2e.sql`. But a screen full of
-- «ZZZ Difusión Venue 014» is not read as a screen: the names are all one
-- length, truncate alike and hide what a real season does to a row.
--
-- So the sweep (`apps/web/tests/sweep.spec.ts`, and only it) loads this file
-- before photographing: the names a person reads become those of a small
-- company on tour. Slugs and ids do not change, so every address still opens.
-- After it the base no longer serves the E2E (they look names up): rebuild
-- with `pnpm test:db`, as after any sweep.
--
-- Invented people; the venues are public theatres and festivals. Local only:
-- it is loaded through the suites container (`supabase_db_zerotour-suites`).

begin;

update workspace set name = 'Cia. La Marea' where slug = 'playwright';
update account set name = 'Cia. La Marea' where name = 'Playwright Account';
update user_profile set full_name = 'Aina Soler' where full_name = 'Playwright Staging Admin';
update person set full_name = 'Aina Soler' where full_name = 'Playwright Staging Admin';
update workspace_person set full_name = 'Aina Soler' where full_name = 'Playwright Staging Admin';

update project set name = 'Sal de tierra' where slug = 'zzz-e2e-collab';
update project set name = 'Nit de vidre' where slug = 'zzz-difusion';
update project set name = 'Tres mares' where slug = 'zzz-rls-foreign-project';

update line set name = 'Gira 26-27' where slug = 'zzz-e2e-main-line';
update line set name = 'Campaña de otoño' where slug = 'zzz-e2e-modules';
update line set name = 'Difusión 2026/27' where slug = 'zzz-difusion-2026-27';
update line set name = 'Gira de verano' where slug = 'zzz-rls-foreign-line';

update performance set venue_name = 'Sala La Planeta' where venue_name = 'ZZZ E2E Agenda Teatre';
update bolo set venue_name = 'Sala La Planeta' where venue_name = 'ZZZ E2E Agenda Teatre';
update performance set venue_name = 'Teatro Lope de Vega' where venue_name = 'Synthetic Venue';
update bolo set venue_name = 'Teatro Lope de Vega' where venue_name = 'Synthetic Venue';
update date set title = 'Ensayo general' where title = 'ZZZ E2E Ensayo';
update date set title = 'Rueda de prensa' where title = 'ZZZ E2E Prensa';
update venue set name = 'Teatre Conservatori', city = 'Manresa' where slug = 'zzz-e2e-venue';

with names (n, name, city, country) as (
  values
    (1, 'Teatre Principal', 'Olot', 'ES'),
    (2, 'Teatro Circo', 'Albacete', 'ES'),
    (3, 'Teatre Auditori de Granollers', 'Granollers', 'ES'),
    (4, 'Teatro Calderón', 'Valladolid', 'ES'),
    (5, 'Teatre Kursaal', 'Manresa', 'ES'),
    (6, 'Teatro Bretón de los Herreros', 'Logroño', 'ES'),
    (7, 'Teatre L''Artesà', 'El Prat de Llobregat', 'ES'),
    (8, 'Teatro Principal', 'Zaragoza', 'ES'),
    (9, 'Teatre Bartrina', 'Reus', 'ES'),
    (10, 'Teatro Rosalía de Castro', 'A Coruña', 'ES'),
    (11, 'Teatre de Lloret', 'Lloret de Mar', 'ES'),
    (12, 'Teatro Cervantes', 'Málaga', 'ES'),
    (13, 'Teatre Municipal de Roses', 'Roses', 'ES'),
    (14, 'Teatro Palacio Valdés', 'Avilés', 'ES'),
    (15, 'Teatre Zorrilla', 'Badalona', 'ES'),
    (16, 'Teatro Jovellanos', 'Gijón', 'ES'),
    (17, 'Théâtre de l''Archipel', 'Perpignan', 'FR'),
    (18, 'Scène nationale d''Albi', 'Albi', 'FR'),
    (19, 'Teatro Viriato', 'Viseu', 'PT'),
    (20, 'FiraTàrrega', 'Tàrrega', 'ES'),
    (21, 'Festival de Otoño', 'Madrid', 'ES'),
    (22, 'Mostra d''Igualada', 'Igualada', 'ES'),
    (23, 'Teatre Micalet', 'València', 'ES'),
    (24, 'Teatro Arbolé', 'Zaragoza', 'ES')
)
update workspace_organization o
set name = names.name, city = names.city, country = names.country
from names
where o.slug = 'zzz-difusion-venue-' || lpad(names.n::text, 3, '0');

create temporary table sweep_people (n int, full_name text, email text) on commit drop;
insert into sweep_people values
  (1, 'Marta Vidal', 'marta.vidal@example.test'),
  (2, 'Jordi Puig', 'jordi.puig@example.test'),
  (3, 'Lucía Navarro', 'lucia.navarro@example.test'),
  (4, 'Pau Ferrer', 'pau.ferrer@example.test'),
  (5, 'Irene Castaño', 'irene.castano@example.test'),
  (6, 'Oriol Mas', 'oriol.mas@example.test'),
  (7, 'Nuria Beltrán', 'nuria.beltran@example.test'),
  (8, 'Carlos Iborra', 'carlos.iborra@example.test'),
  (9, 'Laia Serrat', 'laia.serrat@example.test'),
  (10, 'Andrés Molina', 'andres.molina@example.test'),
  (11, 'Clara Fontana', 'clara.fontana@example.test'),
  (12, 'Íñigo Larrea', 'inigo.larrea@example.test'),
  (13, 'Sílvia Roca', 'silvia.roca@example.test'),
  (14, 'Mateo Giner', 'mateo.giner@example.test'),
  (15, 'Aitana Pons', 'aitana.pons@example.test'),
  (16, 'Hugo Barreda', 'hugo.barreda@example.test'),
  (17, 'Camille Roux', 'camille.roux@example.test'),
  (18, 'Julien Morel', 'julien.morel@example.test'),
  (19, 'Inês Tavares', 'ines.tavares@example.test'),
  (20, 'Berta Coll', 'berta.coll@example.test'),
  (21, 'Sergio Lanza', 'sergio.lanza@example.test'),
  (22, 'Mireia Tort', 'mireia.tort@example.test'),
  (23, 'Vicent Soriano', 'vicent.soriano@example.test'),
  (24, 'Elena Rubira', 'elena.rubira@example.test');

update person p
set full_name = s.full_name, email = s.email
from sweep_people s
where p.slug = 'zzz-difusion-contact-' || lpad(s.n::text, 3, '0');

update workspace_person wp
set full_name = s.full_name, email = s.email
from sweep_people s
where wp.slug = 'zzz-difusion-contact-' || lpad(s.n::text, 3, '0');

-- What comes next, in a person's words and not all the same.
update conversation
set next_action_note = (array[
  'Enviar dossier y fechas de otoño',
  'Llamar para cerrar el caché',
  'Esperan la ficha técnica',
  'Volver a escribir después del festival'
])[1 + (right(slug, 3)::int % 4)]
where slug like 'zzz-difusion-conversation-%' and next_action_note is not null;

-- Whatever a spec left behind with the mark, read without it.
update performance set venue_name = regexp_replace(venue_name, '^ZZZ (E2E )?', '') where venue_name like 'ZZZ %';
update bolo set venue_name = regexp_replace(venue_name, '^ZZZ (E2E )?', '') where venue_name like 'ZZZ %';
update date set title = regexp_replace(title, '^ZZZ (E2E )?', '') where title like 'ZZZ %';
update line set name = regexp_replace(name, '^ZZZ (E2E )?', '') where name like 'ZZZ %';
update project set name = regexp_replace(name, '^ZZZ (E2E )?', '') where name like 'ZZZ %';

commit;
