-- RETOUR de 20261203100000_la_societe_sans_cle_etrangere (plan
-- legal-entities, E5).
--
-- Ce fichier s'ajoute comme une migration EN AVANT : on le copie dans
-- `prisma/migrations/<horodatage du jour>_la_societe_retrouve_ses_cles/migration.sql`
-- et `prisma migrate deploy` l'applique. `migrate resolve --rolled-back` ne
-- vaut que pour une migration en échec ; une migration appliquée ne se
-- « désapplique » pas, on en écrit une autre qui défait. Le schéma Prisma
-- retrouve ses relations vers `LegalEntity` dans le même déploiement. Le
-- geste se décide avec Hugo.
--
-- Il fait, dans UNE transaction :
--   1. chercher les orphelins (un identifiant de société qu'aucune société ne
--      porte) et S'ARRÊTER s'il y en a : une clé ne se pose pas sur eux, et
--      le geste qui les a écrits est à corriger d'abord ;
--   2. recréer les dix-huit clés `NOT VALID`, avec leur nom et leurs règles
--      réels (lus dans `pg_constraint.confdeltype` / `confupdtype` avant E5,
--      le 2026-12-03 : toutes `ON DELETE RESTRICT ON UPDATE CASCADE`) ;
--   3. les valider ;
--   4. retirer le déclencheur qui interdit la suppression d'une société — la
--      clé `RESTRICT` reprend ce rôle par ricochet.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1. Les orphelins.
DO $$
DECLARE
    found TEXT;
BEGIN
    SELECT string_agg(tbl || ' (' || n || ')', ', ') INTO found FROM (
    SELECT 'account_bank_export' AS tbl, count(*) AS n FROM "public"."account_bank_export" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'bank_return_check' AS tbl, count(*) AS n FROM "public"."bank_return_check" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'billing_mode_dates' AS tbl, count(*) AS n FROM "public"."billing_mode_dates" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'card_invoice_outcome' AS tbl, count(*) AS n FROM "public"."card_invoice_outcome" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'collection_autopilot_run' AS tbl, count(*) AS n FROM "public"."collection_autopilot_run" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'collection_batch' AS tbl, count(*) AS n FROM "public"."collection_batch" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'invoice' AS tbl, count(*) AS n FROM "public"."invoice" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'invoice_autopilot_run' AS tbl, count(*) AS n FROM "public"."invoice_autopilot_run" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'invoice_monthly_outcome' AS tbl, count(*) AS n FROM "public"."invoice_monthly_outcome" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'invoice_number_counter' AS tbl, count(*) AS n FROM "public"."invoice_number_counter" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'known_bank_account' AS tbl, count(*) AS n FROM "public"."known_bank_account" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'legal_entity_bank_limits' AS tbl, count(*) AS n FROM "public"."legal_entity_bank_limits" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'mandate_bank_export' AS tbl, count(*) AS n FROM "public"."mandate_bank_export" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'payer_billing_mode' AS tbl, count(*) AS n FROM "public"."payer_billing_mode" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'payer_collection_means' AS tbl, count(*) AS n FROM "public"."payer_collection_means" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'payment_mandates' AS tbl, count(*) AS n FROM "public"."payment_mandates" x
     WHERE x."creditor_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."creditor_id")
    UNION ALL
    SELECT 'period_quote' AS tbl, count(*) AS n FROM "public"."period_quote" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    UNION ALL
    SELECT 'period_quote_counter' AS tbl, count(*) AS n FROM "public"."period_quote_counter" x
     WHERE x."legal_entity_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "public"."legal_entities" le WHERE le."id" = x."legal_entity_id")
    ) AS o WHERE n > 0;
    IF found IS NOT NULL THEN
        RAISE EXCEPTION 'la_societe_retrouve_ses_cles: des lignes citent une société inconnue — %. Rien n''est appliqué ; corriger ces lignes avant de reposer les clés', found;
    END IF;
END;
$$;

-- 2. Les clés, sans relire les lignes (verrou court).
ALTER TABLE "public"."account_bank_export" ADD CONSTRAINT "account_bank_export_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."bank_return_check" ADD CONSTRAINT "bank_return_check_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."billing_mode_dates" ADD CONSTRAINT "billing_mode_dates_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."card_invoice_outcome" ADD CONSTRAINT "card_invoice_outcome_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."collection_autopilot_run" ADD CONSTRAINT "collection_autopilot_run_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."collection_batch" ADD CONSTRAINT "collection_batch_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."invoice" ADD CONSTRAINT "invoice_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."invoice_autopilot_run" ADD CONSTRAINT "invoice_autopilot_run_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."invoice_monthly_outcome" ADD CONSTRAINT "invoice_monthly_outcome_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."invoice_number_counter" ADD CONSTRAINT "invoice_number_counter_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."known_bank_account" ADD CONSTRAINT "known_bank_account_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."legal_entity_bank_limits" ADD CONSTRAINT "legal_entity_bank_limits_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."mandate_bank_export" ADD CONSTRAINT "mandate_bank_export_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."payer_billing_mode" ADD CONSTRAINT "payer_billing_mode_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."payer_collection_means" ADD CONSTRAINT "payer_collection_means_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."payment_mandates" ADD CONSTRAINT "payment_mandates_creditor_id_fkey" FOREIGN KEY ("creditor_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."period_quote" ADD CONSTRAINT "period_quote_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "public"."period_quote_counter" ADD CONSTRAINT "period_quote_counter_legal_entity_id_fkey" FOREIGN KEY ("legal_entity_id") REFERENCES "public"."legal_entities"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- 3. La validation. Tout tient dans UNE transaction : les verrous posés par
-- les `ADD … NOT VALID` sont tenus jusqu'au COMMIT, et les écritures des
-- tables filles (`invoice` comprise) attendent pendant la relecture. Court
-- sur nos volumes ; à jouer hors des heures d'émission.
ALTER TABLE "public"."account_bank_export" VALIDATE CONSTRAINT "account_bank_export_legal_entity_id_fkey";
ALTER TABLE "public"."bank_return_check" VALIDATE CONSTRAINT "bank_return_check_legal_entity_id_fkey";
ALTER TABLE "public"."billing_mode_dates" VALIDATE CONSTRAINT "billing_mode_dates_legal_entity_id_fkey";
ALTER TABLE "public"."card_invoice_outcome" VALIDATE CONSTRAINT "card_invoice_outcome_legal_entity_id_fkey";
ALTER TABLE "public"."collection_autopilot_run" VALIDATE CONSTRAINT "collection_autopilot_run_legal_entity_id_fkey";
ALTER TABLE "public"."collection_batch" VALIDATE CONSTRAINT "collection_batch_legal_entity_id_fkey";
ALTER TABLE "public"."invoice" VALIDATE CONSTRAINT "invoice_legal_entity_id_fkey";
ALTER TABLE "public"."invoice_autopilot_run" VALIDATE CONSTRAINT "invoice_autopilot_run_legal_entity_id_fkey";
ALTER TABLE "public"."invoice_monthly_outcome" VALIDATE CONSTRAINT "invoice_monthly_outcome_legal_entity_id_fkey";
ALTER TABLE "public"."invoice_number_counter" VALIDATE CONSTRAINT "invoice_number_counter_legal_entity_id_fkey";
ALTER TABLE "public"."known_bank_account" VALIDATE CONSTRAINT "known_bank_account_legal_entity_id_fkey";
ALTER TABLE "public"."legal_entity_bank_limits" VALIDATE CONSTRAINT "legal_entity_bank_limits_legal_entity_id_fkey";
ALTER TABLE "public"."mandate_bank_export" VALIDATE CONSTRAINT "mandate_bank_export_legal_entity_id_fkey";
ALTER TABLE "public"."payer_billing_mode" VALIDATE CONSTRAINT "payer_billing_mode_legal_entity_id_fkey";
ALTER TABLE "public"."payer_collection_means" VALIDATE CONSTRAINT "payer_collection_means_legal_entity_id_fkey";
ALTER TABLE "public"."payment_mandates" VALIDATE CONSTRAINT "payment_mandates_creditor_id_fkey";
ALTER TABLE "public"."period_quote" VALIDATE CONSTRAINT "period_quote_legal_entity_id_fkey";
ALTER TABLE "public"."period_quote_counter" VALIDATE CONSTRAINT "period_quote_counter_legal_entity_id_fkey";

-- 4. L'interdit de suppression laisse la place aux clés.
DROP TRIGGER "legal_entity_never_deleted" ON "public"."legal_entities";
DROP FUNCTION "legal_entity_never_deleted"();

COMMIT;
