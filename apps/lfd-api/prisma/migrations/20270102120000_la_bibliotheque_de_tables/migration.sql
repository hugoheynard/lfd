-- LA BIBLIOTHÈQUE DE TABLES, la répartition des places autour de chaque table, et
-- la découpe d'une grande table en parties
-- (`documentation/folie-event/plan-de-table.md`, § 10).
--
-- ADDITIVE : une table neuve et deux colonnes à valeur par défaut. Les tables déjà
-- dessinées gardent leurs chaises tout autour, d'un seul tenant ; celles des salles, rangées en JSON,
-- reçoivent les mêmes valeurs.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   DROP TABLE "seating"."table_model";
--   ALTER TABLE "seating"."dining_table" DROP COLUMN "arrangement", DROP COLUMN "sections";
-- Il perd les modèles, les répartitions et les découpes choisies.

ALTER TABLE "seating"."dining_table"
  ADD COLUMN "arrangement" TEXT NOT NULL DEFAULT 'around',
  ADD COLUMN "sections" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "seating"."dining_table"
  ADD CONSTRAINT "dining_table_arrangement_known" CHECK ("arrangement" IN ('around', 'facing')),
  ADD CONSTRAINT "dining_table_round_is_around" CHECK ("shape" <> 'round' OR "arrangement" = 'around');

UPDATE "seating"."room"
   SET "tables" = (
     SELECT jsonb_agg(jsonb_build_object('arrangement', 'around', 'sections', '[]'::jsonb) || entry.value ORDER BY entry.position)
       FROM jsonb_array_elements("tables") WITH ORDINALITY AS entry(value, position)
   )
 WHERE jsonb_array_length("tables") > 0;

CREATE TABLE "seating"."table_model" (
    "id" TEXT NOT NULL,
    "place_type" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shape" TEXT NOT NULL,
    "width_cm" INTEGER NOT NULL,
    "length_cm" INTEGER NOT NULL,
    "seats" INTEGER NOT NULL,
    "arrangement" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "table_model_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "table_model_shape_known" CHECK ("shape" IN ('round', 'rectangle')),
    CONSTRAINT "table_model_arrangement_known" CHECK ("arrangement" IN ('around', 'facing')),
    CONSTRAINT "table_model_round_is_around" CHECK ("shape" <> 'round' OR "arrangement" = 'around'),
    CONSTRAINT "table_model_size_positive" CHECK ("width_cm" > 0 AND "length_cm" > 0 AND "seats" >= 1)
);

CREATE INDEX "table_model_place_type_place_id_idx" ON "seating"."table_model"("place_type", "place_id");
