-- RETOUR ARRIÈRE de 20270105130000_le_prelevement_des_factures_libres
-- (documentation/comptabilite/facturation/plan-facture-libre-au-prelevement.md, § 10).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main.
--
-- 🔴 Redéployer d'abord le code d'avant. Perd le réglage : tout redevient fermé.
SET lock_timeout = '5s';

ALTER TABLE "public"."manual_invoice_settings" DROP COLUMN "direct_debit_open";
