-- RETOUR ARRIÈRE de 20261202190000_l_emetteur_et_les_reglages_de_prelevement.
--
-- Après l'avoir joué, dire à Prisma que la migration n'est plus appliquée :
--   pnpm --filter lfd-api exec prisma migrate resolve --rolled-back 20261202190000_l_emetteur_et_les_reglages_de_prelevement
-- et redéployer le code d'avant E2 avec lui : le code d'E2 ne lit plus les
-- colonnes de `legal_entities`.
--
-- Ce qu'il fait, dans UNE transaction : recopier dans `legal_entities` ce que
-- les tables neuves portent (préfixe d'abord : le perdre arrêterait la
-- facturation), rétablir les deux déclencheurs du préfixe sur
-- `legal_entities`, puis supprimer les tables neuves. Le geste se décide avec
-- Hugo.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 1. La recopie, avant tout DROP. Le gel du préfixe de `legal_entities` est
-- retiré à ce moment-là : la recopie ne le heurte pas.
UPDATE "public"."legal_entities" AS le
   SET "invoice_prefix" = i."invoice_prefix",
       "invoice_late_penalty_rate_bp" = i."invoice_late_penalty_rate_bp",
       "invoice_recovery_indemnity_cents" = i."invoice_recovery_indemnity_cents",
       "invoice_early_payment_discount" = i."invoice_early_payment_discount",
       "transfer_due_days_after_issue" = i."transfer_due_days_after_issue"
  FROM "public"."invoice_issuer" AS i
 WHERE i."legal_entity_id" = le."id";

UPDATE "public"."legal_entities" AS le
   SET "mandate_contract_description" = c."mandate_contract_description",
       "mandate_payment_type" = c."mandate_payment_type",
       "mandate_scheme" = c."mandate_scheme",
       "pre_notification_days" = c."pre_notification_days",
       "auto_collection_enabled" = c."auto_collection_enabled",
       "auto_collection_delay_hours" = c."auto_collection_delay_hours",
       "collection_days_after_closure" = c."collection_days_after_closure",
       "deposit_cutoff_business_days" = c."deposit_cutoff_business_days",
       "deposit_cutoff_time" = c."deposit_cutoff_time"
  FROM "public"."entity_collection_settings" AS c
 WHERE c."legal_entity_id" = le."id";

-- 2. Les déclencheurs du préfixe reviennent sur `legal_entities`.
CREATE OR REPLACE FUNCTION "invoice_prefix_of_entity"() RETURNS trigger AS $$
DECLARE
    entity_prefix TEXT;
BEGIN
    SELECT "invoice_prefix" INTO entity_prefix
        FROM "legal_entities" WHERE "id" = NEW."legal_entity_id"
        FOR SHARE;
    IF entity_prefix IS DISTINCT FROM NEW."invoice_prefix" THEN
        RAISE EXCEPTION 'invoice_prefix_of_entity: la pièce % porte le préfixe %, son entité % numérote sous %', NEW."number", NEW."invoice_prefix", NEW."legal_entity_id", entity_prefix;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION "legal_entity_invoice_prefix_frozen"() RETURNS trigger AS $$
BEGIN
    IF NEW."invoice_prefix" IS DISTINCT FROM OLD."invoice_prefix"
        AND EXISTS (SELECT 1 FROM "invoice" WHERE "legal_entity_id" = OLD."id") THEN
        RAISE EXCEPTION 'legal_entity_invoice_prefix_frozen: l''entité % a déjà émis sous le préfixe %, il ne devient pas %', OLD."id", OLD."invoice_prefix", NEW."invoice_prefix";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "legal_entity_invoice_prefix_frozen"
    BEFORE UPDATE ON "public"."legal_entities"
    FOR EACH ROW EXECUTE FUNCTION "legal_entity_invoice_prefix_frozen"();

-- 3. Les tables neuves.
DROP TABLE "public"."invoice_issuer";
DROP FUNCTION "invoice_issuer_prefix_frozen"();
DROP TABLE "public"."entity_collection_settings";

COMMIT;
