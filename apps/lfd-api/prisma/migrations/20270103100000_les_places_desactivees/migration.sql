-- LES PLACES DÉSACTIVÉES d'une table (`documentation/folie-event/plan-de-table.md`, § 10).
--
-- ADDITIVE : une colonne à valeur par défaut, et la même clé vide dans les tables
-- des salles, rangées en JSON. Aucune place n'est désactivée.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   ALTER TABLE "seating"."dining_table" DROP COLUMN "closed_seats";
-- Il rouvre toutes les places.

ALTER TABLE "seating"."dining_table"
  ADD COLUMN "closed_seats" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

UPDATE "seating"."room"
   SET "tables" = (
     SELECT jsonb_agg(jsonb_build_object('closedSeats', '[]'::jsonb) || entry.value ORDER BY entry.position)
       FROM jsonb_array_elements("tables") WITH ORDINALITY AS entry(value, position)
   )
 WHERE jsonb_array_length("tables") > 0;
