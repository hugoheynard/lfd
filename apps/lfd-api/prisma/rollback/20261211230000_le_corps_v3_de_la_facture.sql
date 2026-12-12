-- RETOUR ARRIÈRE de 20261211230000_le_corps_v3_de_la_facture. MANUEL.
--
-- Échoue tant qu'une pièce v3 existe : une facture émise ne se supprime pas.
-- Ne se joue qu'avant toute facture libre, avec le code d'avant ce lot.

BEGIN;
ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_body_version_known";
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_body_version_v2" CHECK ("body_version" = 2);
COMMIT;

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261211230000_le_corps_v3_de_la_facture';
