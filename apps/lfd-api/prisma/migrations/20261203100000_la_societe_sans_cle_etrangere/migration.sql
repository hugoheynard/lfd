-- La société ne retient plus personne par une clé étrangère (plan
-- legal-entities, E5 ; § 8 bis et § 8 ter bis).
--
-- Une société ne se supprime jamais, elle s'archive : les dix-huit clés vers
-- `legal_entities` ne protégeaient que contre un identifiant inconnu à
-- l'insertion, et ce refus vit désormais dans le geste qui écrit (il relit la
-- société par le canal du bloc `legal-entities`). L'interdit de suppression,
-- que la clé `ON DELETE RESTRICT` tenait par ricochet, devient une règle en
-- base : un déclencheur `BEFORE DELETE` qui refuse.
--
-- Aucun mouvement de données. Les index des colonnes `legal_entity_id` /
-- `creditor_id` restent, comme leur `NOT NULL`.
--
-- Les dix-huit clés ont été lues dans `pg_constraint` (`confrelid =
-- 'legal_entities'::regclass`) le 2026-12-03 ; toutes `ON DELETE RESTRICT ON
-- UPDATE CASCADE`. Le retour est `prisma/rollback/20261203100000_la_societe_sans_cle_etrangere.sql`.

-- Le déclencheur est par ligne : il ne voit pas un `TRUNCATE`, que les clés
-- refusaient sans `CASCADE`. Aucun code servi ne tronque cette table ; le
-- harnais e2e le fait, et c'est voulu. L'`id` d'une société ne change jamais
-- (ULID posé à la déclaration) : la perte d'`ON UPDATE CASCADE` ne coûte rien.

-- Borne l'attente des verrous des tables filles : une transaction longue fait
-- échouer la migration au lieu de mettre le trafic en file derrière elle.
SET lock_timeout = '5s';

-- 1. Les clés, une par une, nommées.
ALTER TABLE "public"."account_bank_export" DROP CONSTRAINT "account_bank_export_legal_entity_id_fkey";
ALTER TABLE "public"."bank_return_check" DROP CONSTRAINT "bank_return_check_legal_entity_id_fkey";
ALTER TABLE "public"."billing_mode_dates" DROP CONSTRAINT "billing_mode_dates_legal_entity_id_fkey";
ALTER TABLE "public"."card_invoice_outcome" DROP CONSTRAINT "card_invoice_outcome_legal_entity_id_fkey";
ALTER TABLE "public"."collection_autopilot_run" DROP CONSTRAINT "collection_autopilot_run_legal_entity_id_fkey";
ALTER TABLE "public"."collection_batch" DROP CONSTRAINT "collection_batch_legal_entity_id_fkey";
ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_legal_entity_id_fkey";
ALTER TABLE "public"."invoice_autopilot_run" DROP CONSTRAINT "invoice_autopilot_run_legal_entity_id_fkey";
ALTER TABLE "public"."invoice_monthly_outcome" DROP CONSTRAINT "invoice_monthly_outcome_legal_entity_id_fkey";
ALTER TABLE "public"."invoice_number_counter" DROP CONSTRAINT "invoice_number_counter_legal_entity_id_fkey";
ALTER TABLE "public"."known_bank_account" DROP CONSTRAINT "known_bank_account_legal_entity_id_fkey";
ALTER TABLE "public"."legal_entity_bank_limits" DROP CONSTRAINT "legal_entity_bank_limits_legal_entity_id_fkey";
ALTER TABLE "public"."mandate_bank_export" DROP CONSTRAINT "mandate_bank_export_legal_entity_id_fkey";
ALTER TABLE "public"."payer_billing_mode" DROP CONSTRAINT "payer_billing_mode_legal_entity_id_fkey";
ALTER TABLE "public"."payer_collection_means" DROP CONSTRAINT "payer_collection_means_legal_entity_id_fkey";
ALTER TABLE "public"."payment_mandates" DROP CONSTRAINT "payment_mandates_creditor_id_fkey";
ALTER TABLE "public"."period_quote" DROP CONSTRAINT "period_quote_legal_entity_id_fkey";
ALTER TABLE "public"."period_quote_counter" DROP CONSTRAINT "period_quote_counter_legal_entity_id_fkey";

-- 2. Une société ne se supprime jamais : elle s'archive.
CREATE FUNCTION "legal_entity_never_deleted"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'legal_entity_never_deleted: la société % ne se supprime pas — elle s''archive (« Archiver l''entité » sur sa fiche), et ses factures, mandats et lots la citent encore', OLD."id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "legal_entity_never_deleted"
    BEFORE DELETE ON "public"."legal_entities"
    FOR EACH ROW EXECUTE FUNCTION "legal_entity_never_deleted"();

-- 3. La garde : plus aucune clé vers la société, et l'interdit en place.
DO $$
DECLARE
    remaining INTEGER;
BEGIN
    SELECT count(*) INTO remaining
      FROM pg_constraint
     WHERE contype = 'f' AND confrelid = '"public"."legal_entities"'::regclass;
    IF remaining <> 0 THEN
        RAISE EXCEPTION 'la_societe_sans_cle_etrangere: % clé(s) étrangère(s) pointent encore legal_entities — rien n''est appliqué', remaining;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
         WHERE tgrelid = '"public"."legal_entities"'::regclass
           AND tgname = 'legal_entity_never_deleted'
           AND NOT tgisinternal
    ) THEN
        RAISE EXCEPTION 'la_societe_sans_cle_etrangere: le déclencheur legal_entity_never_deleted manque — rien n''est appliqué';
    END IF;
END;
$$;
