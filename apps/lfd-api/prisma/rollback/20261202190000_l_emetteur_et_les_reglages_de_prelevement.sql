-- RETOUR ARRIÈRE de 20261202190000_l_emetteur_et_les_reglages_de_prelevement.
--
-- Ce fichier s'ajoute comme une migration EN AVANT : on le copie dans
-- `prisma/migrations/<horodatage du jour>_l_emetteur_rendu_a_la_societe/migration.sql`
-- et `prisma migrate deploy` l'applique. `migrate resolve --rolled-back` ne
-- vaut que pour une migration en échec ; une migration appliquée ne se
-- « désapplique » pas, on en écrit une autre qui défait. Le code d'avant E2
-- (et son schéma Prisma) part dans le même déploiement : le code d'E2 ne lit
-- plus les colonnes de `legal_entities`. Si E5 est servie, son retour
-- (`20261203100000_la_societe_sans_cle_etrangere.sql`) passe d'abord.
--
-- Ce qu'il fait, dans UNE transaction : recopier dans `legal_entities` ce que
-- les tables neuves portent (préfixe d'abord : le perdre arrêterait la
-- facturation), rétablir les deux déclencheurs du préfixe sur
-- `legal_entities`, puis supprimer les tables neuves. Le geste se décide avec
-- Hugo.
--
-- Fenêtre : les `DROP TABLE` partent avant que l'image d'avant E2 soit
-- servie ; pendant une à deux minutes, l'image d'E2 lit des tables absentes
-- (émission et prélèvement en erreur). À jouer hors des heures d'émission.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- 0. Chaque société a sa ligne d'émetteur et de réglages, sinon la recopie
-- laisserait un préfixe ancien que le déclencheur rétabli refuserait.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."legal_entities" le
              WHERE NOT EXISTS (SELECT 1 FROM "public"."invoice_issuer" i WHERE i."legal_entity_id" = le."id")
                 OR NOT EXISTS (SELECT 1 FROM "public"."entity_collection_settings" c WHERE c."legal_entity_id" = le."id")) THEN
    RAISE EXCEPTION 'retour E2 arrêté : une société n''a pas sa ligne dans invoice_issuer ou entity_collection_settings';
  END IF;
END $$;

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
