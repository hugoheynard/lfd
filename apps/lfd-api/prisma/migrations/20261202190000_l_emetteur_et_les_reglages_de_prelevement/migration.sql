-- L'ÉMETTEUR DES FACTURES ET LES RÉGLAGES DU PRÉLÈVEMENT, sortis de
-- `legal_entities` — documentation/comptabilite/facturation/plan-legal-entities.md,
-- § 2.2, § 2.3, § 4.1 et § 5 (lot E2).
--
-- 1. Deux tables neuves, clé `legal_entity_id`, sans clé étrangère vers la
--    société (elles appartiennent à la comptabilité de l'application) :
--    `invoice_issuer` (préfixe, mentions de paiement, échéance au virement) et
--    `entity_collection_settings` (pré-notification, calendrier, automatisme,
--    réglages des mandats). Leurs CHECK sont ceux de `legal_entities`, même
--    expression, sous leur nom. Les index uniques existent AVANT la copie :
--    une copie fautive échoue.
-- 2. Copie : une ligne par entité, archivées comprises.
-- 3. Les règles du préfixe suivent la colonne : `invoice_prefix_of_entity`
--    lit `invoice_issuer` ; le gel du préfixe passe sur `invoice_issuer`, et
--    `legal_entity_invoice_prefix_frozen` quitte `legal_entities`.
--
-- ADDITIVE à l'exception du déclencheur retiré (§ 4.1, 3). Les colonnes
-- copiées RESTENT dans `legal_entities` avec leurs CHECK et l'index de
-- `invoice_prefix` ; elles sortent seulement du schéma Prisma (écart admis
-- dans `prisma/schema-drift-admitted.json`). Aucun droit accordé à un rôle.
--
-- Retour arrière : `prisma/rollback/20261202190000_l_emetteur_et_les_reglages_de_prelevement.sql`.
-- Il ne recopie rien : après la bascule, les tables neuves divergent des
-- colonnes mortes.

SET lock_timeout = '5s';

-- 1. Les tables, leurs index et leurs CHECK.
CREATE TABLE "public"."invoice_issuer" (
    "legal_entity_id" TEXT NOT NULL,
    "invoice_prefix" TEXT,
    "invoice_late_penalty_rate_bp" INTEGER,
    "invoice_recovery_indemnity_cents" INTEGER,
    "invoice_early_payment_discount" TEXT,
    "transfer_due_days_after_issue" INTEGER NOT NULL DEFAULT 15,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "invoice_issuer_pkey" PRIMARY KEY ("legal_entity_id"),
    CONSTRAINT "invoice_issuer_invoice_prefix_shape"
        CHECK ("invoice_prefix" IS NULL OR "invoice_prefix" ~ '^[A-Z]{2,6}$'),
    CONSTRAINT "invoice_issuer_invoice_late_penalty_rate_range"
        CHECK ("invoice_late_penalty_rate_bp" IS NULL OR "invoice_late_penalty_rate_bp" BETWEEN 1 AND 10000),
    CONSTRAINT "invoice_issuer_invoice_recovery_indemnity_range"
        CHECK ("invoice_recovery_indemnity_cents" IS NULL OR "invoice_recovery_indemnity_cents" BETWEEN 4000 AND 100000),
    CONSTRAINT "invoice_issuer_invoice_early_payment_discount_length"
        CHECK ("invoice_early_payment_discount" IS NULL OR char_length("invoice_early_payment_discount") BETWEEN 1 AND 200)
);
CREATE UNIQUE INDEX "invoice_issuer_invoice_prefix_key" ON "public"."invoice_issuer"("invoice_prefix");

CREATE TABLE "public"."entity_collection_settings" (
    "legal_entity_id" TEXT NOT NULL,
    "mandate_contract_description" TEXT NOT NULL DEFAULT '',
    "mandate_payment_type" "public"."MandatePaymentType" NOT NULL DEFAULT 'recurrent',
    "mandate_scheme" "public"."SepaScheme" NOT NULL DEFAULT 'B2B',
    "pre_notification_days" INTEGER NOT NULL DEFAULT 14,
    "auto_collection_enabled" BOOLEAN NOT NULL DEFAULT false,
    "auto_collection_delay_hours" INTEGER NOT NULL DEFAULT 1,
    "collection_days_after_closure" INTEGER,
    "deposit_cutoff_business_days" INTEGER,
    "deposit_cutoff_time" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "entity_collection_settings_pkey" PRIMARY KEY ("legal_entity_id"),
    CONSTRAINT "entity_collection_settings_auto_collection_delay_hours_range"
        CHECK ("auto_collection_delay_hours" BETWEEN 1 AND 23),
    CONSTRAINT "entity_collection_settings_collection_days_after_closure_range"
        CHECK ("collection_days_after_closure" IS NULL OR "collection_days_after_closure" BETWEEN 1 AND 60),
    CONSTRAINT "entity_collection_settings_deposit_cutoff_complete"
        CHECK (("deposit_cutoff_business_days" IS NULL) = ("deposit_cutoff_time" IS NULL)),
    CONSTRAINT "entity_collection_settings_deposit_cutoff_range"
        CHECK ("deposit_cutoff_business_days" IS NULL OR "deposit_cutoff_business_days" BETWEEN 1 AND 10),
    CONSTRAINT "entity_collection_settings_deposit_cutoff_time_format"
        CHECK ("deposit_cutoff_time" IS NULL OR "deposit_cutoff_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);

-- 2. La copie : une ligne par entité, archivées comprises.
INSERT INTO "public"."invoice_issuer" (
    "legal_entity_id", "invoice_prefix", "invoice_late_penalty_rate_bp",
    "invoice_recovery_indemnity_cents", "invoice_early_payment_discount",
    "transfer_due_days_after_issue"
)
SELECT "id", "invoice_prefix", "invoice_late_penalty_rate_bp",
       "invoice_recovery_indemnity_cents", "invoice_early_payment_discount",
       "transfer_due_days_after_issue"
  FROM "public"."legal_entities";

INSERT INTO "public"."entity_collection_settings" (
    "legal_entity_id", "mandate_contract_description", "mandate_payment_type",
    "mandate_scheme", "pre_notification_days", "auto_collection_enabled",
    "auto_collection_delay_hours", "collection_days_after_closure",
    "deposit_cutoff_business_days", "deposit_cutoff_time"
)
SELECT "id", "mandate_contract_description", "mandate_payment_type",
       "mandate_scheme", "pre_notification_days", "auto_collection_enabled",
       "auto_collection_delay_hours", "collection_days_after_closure",
       "deposit_cutoff_business_days", "deposit_cutoff_time"
  FROM "public"."legal_entities";

-- 3a. Une pièce n'entre que sous le préfixe de son émetteur, lu `FOR SHARE`
-- sur `invoice_issuer` : la numérotation y prend le même verrou, et un
-- changement de préfixe concurrent attend la fin de l'émission.
CREATE OR REPLACE FUNCTION "invoice_prefix_of_entity"() RETURNS trigger AS $$
DECLARE
    entity_prefix TEXT;
BEGIN
    SELECT "invoice_prefix" INTO entity_prefix
        FROM "invoice_issuer" WHERE "legal_entity_id" = NEW."legal_entity_id"
        FOR SHARE;
    IF entity_prefix IS DISTINCT FROM NEW."invoice_prefix" THEN
        RAISE EXCEPTION 'invoice_prefix_of_entity: la pièce % porte le préfixe %, son entité % numérote sous %', NEW."number", NEW."invoice_prefix", NEW."legal_entity_id", entity_prefix;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 3b. Le gel du préfixe dès la première pièce, sur la table qui le porte.
CREATE FUNCTION "invoice_issuer_prefix_frozen"() RETURNS trigger AS $$
BEGIN
    IF NEW."invoice_prefix" IS DISTINCT FROM OLD."invoice_prefix"
        AND EXISTS (SELECT 1 FROM "invoice" WHERE "legal_entity_id" = OLD."legal_entity_id") THEN
        RAISE EXCEPTION 'invoice_issuer_prefix_frozen: l''entité % a déjà émis sous le préfixe %, il ne devient pas %', OLD."legal_entity_id", OLD."invoice_prefix", NEW."invoice_prefix";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_issuer_prefix_frozen"
    BEFORE UPDATE ON "public"."invoice_issuer"
    FOR EACH ROW EXECUTE FUNCTION "invoice_issuer_prefix_frozen"();

-- 3c. L'ancien gel quitte `legal_entities` : sa colonne n'est plus écrite.
DROP TRIGGER "legal_entity_invoice_prefix_frozen" ON "public"."legal_entities";
DROP FUNCTION "legal_entity_invoice_prefix_frozen"();

-- 4. La garde : une ligne de chaque table neuve par entité, ni plus ni moins.
DO $$
DECLARE
    entities INTEGER;
    issuers INTEGER;
    settings INTEGER;
BEGIN
    SELECT count(*) INTO entities FROM "public"."legal_entities";
    SELECT count(*) INTO issuers FROM "public"."invoice_issuer";
    SELECT count(*) INTO settings FROM "public"."entity_collection_settings";
    IF issuers <> entities OR settings <> entities THEN
        RAISE EXCEPTION 'l_emetteur_et_les_reglages_de_prelevement: % entités, % lignes de facturation, % lignes de prélèvement — la copie est incomplète, rien n''est appliqué', entities, issuers, settings;
    END IF;
END;
$$;
