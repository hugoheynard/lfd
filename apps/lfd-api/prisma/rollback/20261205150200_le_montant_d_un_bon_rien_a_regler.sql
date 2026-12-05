-- RETOUR ARRIÈRE de 20261205150200_le_montant_d_un_bon_rien_a_regler. MANUEL.
--
-- Repose le CHECK d'origine (montant strictement positif). Il échoue tant
-- qu'une ligne `nothing_due` existe : une image d'avant ne sait pas la lire.
-- Vérifier d'abord, avec Hugo,
-- `SELECT count(*) FROM "public"."order_collection" WHERE "state" = 'nothing_due'` = 0.

BEGIN;
ALTER TABLE "public"."order_collection" DROP CONSTRAINT "order_collection_amount";
ALTER TABLE "public"."order_collection"
  ADD CONSTRAINT "order_collection_amount" CHECK ("amount_cents" > 0);
COMMIT;
