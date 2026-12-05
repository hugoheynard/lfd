-- RETOUR ARRIÈRE de 20261205150000_le_reglement_voulu. MANUEL.
--
-- Retire la colonne du règlement voulu. Une commande au compte à zéro passée
-- depuis redeviendrait `free` : elle sortirait de l'assiette des factures à
-- venir. À décider avec Hugo, après avoir compté
-- `SELECT count(*) FROM "public"."orders" WHERE "intended_settlement" = 'account' AND "total_cents" = 0`.
-- Se joue APRÈS les deux retours arrière de l'état `nothing_due`.

DROP TRIGGER "orders_intended_settlement_frozen" ON "public"."orders";
DROP FUNCTION "public"."orders_intended_settlement_frozen"();
ALTER TABLE "public"."orders" DROP COLUMN "intended_settlement";
DROP TYPE "public"."IntendedSettlement";
