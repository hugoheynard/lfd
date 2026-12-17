-- RETOUR ARRIÈRE de 20261226090000_l_export_comptable_sans_doublon. MANUEL.
--
-- 🔴 Les deux tables d'export sont la SEULE trace de ce qui est parti chez le
-- cabinet. Dès qu'un fichier est généré, NE PAS les supprimer : le code d'avant
-- les ignore, les laisser ne coûte rien, et sans elles tout repartirait en
-- double. Ce qui suit ne rend donc que les codes clients d'avant.
--
-- À décider avec Hugo : le cabinet a les codes coupés. Un code « clients
-- divers » raccourci ne revient pas seul : le ressaisir aux réglages.

BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "public"."payer_ledger_account" DROP CONSTRAINT "payer_ledger_account_code_length";
ALTER TABLE "public"."payer_ledger_account" DISABLE TRIGGER "payer_ledger_account_immutable";
UPDATE "public"."payer_ledger_account" SET "code" = "previous_code" WHERE "previous_code" IS NOT NULL;
ALTER TABLE "public"."payer_ledger_account" ENABLE TRIGGER "payer_ledger_account_immutable";
ALTER TABLE "public"."payer_ledger_account" DROP COLUMN "previous_code";
COMMIT;
