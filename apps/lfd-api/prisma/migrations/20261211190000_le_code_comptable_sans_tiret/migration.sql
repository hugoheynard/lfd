-- LE CODE COMPTABLE SANS TIRET : `C-LAFOLIEDOUCE` devient `CLAFOLIEDOUCE`
-- (documentation/comptabilite/facturation/codes-comptables-des-clients.md ;
-- décidé par Hugo le 2026-12-11, avant tout import chez le cabinet).
--
-- RÉÉCRIT les codes déjà figés : c'est la seule réécriture admise, et le
-- verrou revient dans la même transaction. Seul le tiret du préfixe part ; le
-- rang d'un homonyme garde le sien (`CLECHALET-2`). Deux codes distincts
-- restent distincts : tous perdent le même caractère à la même place.
--
-- Pendant la bascule, l'image en ligne lit les codes réécrits (l'export les
-- recopie tels quels) ; si elle fige un code à l'ancienne forme, le CHECK le
-- refuse : un échec à rejouer vaut mieux qu'un code faux figé pour toujours.
--
-- Retour arrière : `prisma/rollback/20261211190000_le_code_comptable_sans_tiret.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."payer_ledger_account" DROP CONSTRAINT "payer_ledger_account_code_shape";
ALTER TABLE "public"."payer_ledger_account" DISABLE TRIGGER "payer_ledger_account_immutable";

UPDATE "public"."payer_ledger_account"
   SET "code" = 'C' || substr("code", 3)
 WHERE "code" LIKE 'C-%';

ALTER TABLE "public"."payer_ledger_account" ENABLE TRIGGER "payer_ledger_account_immutable";
ALTER TABLE "public"."payer_ledger_account"
    ADD CONSTRAINT "payer_ledger_account_code_shape" CHECK ("code" ~ '^C[A-Z0-9]+(-[0-9]+)?$');
