-- Retour arrière de 20261228120000_les_ventes_dans_l_export_comptable.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- 🔴 Dès qu'UNE vente est partie dans un fichier, NE PAS le jouer : la table est
-- la seule trace de ce que le cabinet a reçu, et une vente repartirait en
-- double. Il s'arrête de lui-même. Il s'arrête aussi si un acheteur `retail`
-- existe : sa facture entrerait dans l'export alors que sa vente y est.
--
-- Le jouer avec le retour arrière du code (l'export des ventes).

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."ledger_export_retail_entry") THEN
    RAISE EXCEPTION 'des ventes sont parties dans un export : garder la table, et voir le cabinet';
  END IF;
  IF EXISTS (SELECT 1 FROM "public"."one_off_buyer" WHERE "ledger_choice" = 'retail') THEN
    RAISE EXCEPTION 'des factures de ventes aux particuliers existent : garder le refus de l''export';
  END IF;
  IF EXISTS (SELECT 1 FROM "public"."manual_invoice" WHERE "activity_id" = 'btoc-sales-pf')
     OR EXISTS (SELECT 1 FROM "public"."manual_quote" WHERE "activity_id" = 'btoc-sales-pf')
     OR EXISTS (SELECT 1 FROM "public"."manual_invoice_article" WHERE "activity_id" = 'btoc-sales-pf') THEN
    RAISE EXCEPTION 'l''activité « BTOC - ventes PF » sert à la facture libre : la garder';
  END IF;
END $$;

DROP TRIGGER IF EXISTS "ledger_export_piece_not_retail" ON "public"."ledger_export_piece";
DROP FUNCTION IF EXISTS "public"."ledger_export_piece_not_retail"();

ALTER TABLE "public"."one_off_buyer"
    DROP CONSTRAINT "one_off_buyer_ledger_choice_known",
    ADD CONSTRAINT "one_off_buyer_ledger_choice_known" CHECK ("ledger_choice" IN ('common', 'own'));

ALTER TABLE "public"."accounting_activity_accounts" DISABLE TRIGGER "accounting_activity_accounts_immutable";
DELETE FROM "public"."accounting_activity_accounts" WHERE "activity_id" = 'btoc-sales-pf';
ALTER TABLE "public"."accounting_activity_accounts" ENABLE TRIGGER "accounting_activity_accounts_immutable";
DELETE FROM "public"."accounting_activity" WHERE "id" = 'btoc-sales-pf';

DROP TABLE IF EXISTS "public"."ledger_export_retail_entry";

COMMIT;
