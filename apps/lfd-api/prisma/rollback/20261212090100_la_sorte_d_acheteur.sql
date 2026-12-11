-- RETOUR ARRIÈRE de 20261212090100_la_sorte_d_acheteur. MANUEL.
--
-- Retire la sorte d'acheteur. Ne se joue qu'avec le code d'avant ce lot, et
-- seulement tant qu'aucune pièce n'a été émise à un acheteur ponctuel : elle
-- perdrait ce qui dit où relire son payeur. Vérifier d'abord
-- `SELECT count(*) FROM "public"."invoice" WHERE "buyer_kind" <> 'company'` = 0.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_buyer_kind_known";
ALTER TABLE "public"."invoice" DROP COLUMN "buyer_kind";

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261212090100_la_sorte_d_acheteur';
