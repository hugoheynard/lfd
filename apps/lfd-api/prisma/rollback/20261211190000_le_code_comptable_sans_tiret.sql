-- RETOUR ARRIÈRE de 20261211190000_le_code_comptable_sans_tiret. MANUEL.
--
-- Remet le tiret du préfixe sur tous les codes figés. À décider avec Hugo : un
-- fichier déjà importé par le cabinet sans tiret ne correspondrait plus.

BEGIN;
ALTER TABLE "public"."payer_ledger_account" DROP CONSTRAINT "payer_ledger_account_code_shape";
ALTER TABLE "public"."payer_ledger_account" DISABLE TRIGGER "payer_ledger_account_immutable";
UPDATE "public"."payer_ledger_account" SET "code" = 'C-' || substr("code", 2) WHERE "code" NOT LIKE 'C-%';
ALTER TABLE "public"."payer_ledger_account" ENABLE TRIGGER "payer_ledger_account_immutable";
ALTER TABLE "public"."payer_ledger_account"
    ADD CONSTRAINT "payer_ledger_account_code_shape" CHECK ("code" ~ '^C-[A-Z0-9]+(-[0-9]+)?$');
COMMIT;

-- Puis retirer sa ligne de `_prisma_migrations` : `migrate resolve --rolled-back`
-- ne vise qu'une migration en échec, et Prisma croirait celle-ci appliquée.
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261211190000_le_code_comptable_sans_tiret';
-- Ne se joue qu'avec le code d'avant : le code neuf écrit des codes sans tiret.
