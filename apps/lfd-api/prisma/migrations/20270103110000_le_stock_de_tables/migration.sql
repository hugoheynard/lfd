-- LE STOCK DE TABLES : combien un lieu possède de chaque modèle, et de quel modèle
-- une table posée est la copie (`documentation/folie-event/plan-de-table.md`, § 10).
--
-- ADDITIVE : deux colonnes facultatives, et la même clé vide dans les tables des
-- salles, rangées en JSON. Une table déjà posée ne vient d'aucun modèle.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   ALTER TABLE "seating"."table_model" DROP COLUMN "stock";
--   ALTER TABLE "seating"."dining_table" DROP COLUMN "model_id";
-- Il perd les quantités saisies.

ALTER TABLE "seating"."table_model"
  ADD COLUMN "stock" INTEGER,
  ADD CONSTRAINT "table_model_stock_not_negative" CHECK ("stock" >= 0);

ALTER TABLE "seating"."dining_table" ADD COLUMN "model_id" TEXT;

UPDATE "seating"."room"
   SET "tables" = (
     SELECT jsonb_agg(jsonb_build_object('modelId', NULL) || entry.value ORDER BY entry.position)
       FROM jsonb_array_elements("tables") WITH ORDINALITY AS entry(value, position)
   )
 WHERE jsonb_array_length("tables") > 0;
