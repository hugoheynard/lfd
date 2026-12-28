-- Un plan de table porte plusieurs espaces, chacun à sa place avec son décor. Un plan déjà
-- ouvert devient un plan à un espace, posé à l'origine : ses tables gardent leur position.
--
-- Les cinq colonnes remplacées partent dans le même passage : le plan de table n'a encore
-- jamais été déployé (vérifié le 2026-12-23), aucune API en service ne les lit.
ALTER TABLE "seating"."plan" ADD COLUMN "spaces" JSONB;

UPDATE "seating"."plan"
   SET "spaces" = jsonb_build_array(jsonb_build_object(
         'number', 1,
         'name', '',
         'roomId', NULL,
         'xCm', 0,
         'yCm', 0,
         'widthCm', "width_cm",
         'lengthCm', "length_cm",
         'doors', "doors",
         'partitions', "partitions",
         'blocks', "blocks"
       ));

ALTER TABLE "seating"."plan"
  ALTER COLUMN "spaces" SET NOT NULL,
  ADD CONSTRAINT "plan_has_a_space" CHECK (jsonb_typeof("spaces") = 'array' AND jsonb_array_length("spaces") >= 1),
  DROP COLUMN "width_cm",
  DROP COLUMN "length_cm",
  DROP COLUMN "doors",
  DROP COLUMN "partitions",
  DROP COLUMN "blocks";
