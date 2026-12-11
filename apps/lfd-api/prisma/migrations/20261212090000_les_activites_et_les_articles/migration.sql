-- LES ACTIVITÉS, LES ARTICLES ET L'ACHETEUR PONCTUEL (lot L3 de la facture
-- libre, documentation/comptabilite/facturation/plan-facture-libre.md,
-- § 2.3, § 2.6 ter, § 2.8, § 2.10).
--
-- Propriétaire : `src/lafoliecoffee/accounting/manual-invoicing/`. Aucune clé
-- étrangère ne sort vers un autre bloc : la facture (`invoice_id`) et la
-- société émettrice (`legal_entity_id`) sont des identifiants opaques.
--
-- ADDITIVE : six tables neuves, deux déclencheurs neufs. Aucune ligne
-- existante n'est lue ni modifiée. Une seule ligne est semée : l'activité
-- « BTOB - ventes PF » et ses trois comptes de produit, ceux que l'export VE3
-- écrit aujourd'hui (`LFC_BTOB_SALES_ACCOUNTS`). Aucun droit n'est accordé à
-- un rôle.
--
-- Les déclencheurs sont par LIGNE : ils refusent UPDATE et DELETE, pas
-- TRUNCATE.
--
-- Retour arrière : `prisma/rollback/20261212090000_les_activites_et_les_articles.sql`.

SET lock_timeout = '5s';

-- L'activité : un découpage comptable des ventes de l'application.
CREATE TABLE "public"."accounting_activity" (
    "id"         TEXT NOT NULL,
    "name"       TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_activity_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounting_activity_name_filled" CHECK (btrim("name") <> '')
);

CREATE UNIQUE INDEX "accounting_activity_name_key" ON "public"."accounting_activity"("name");

-- Ses comptes de produit, par taux, DATÉS : un changement ajoute une version.
CREATE TABLE "public"."accounting_activity_accounts" (
    "activity_id"         TEXT NOT NULL,
    "vat_rate_percent"    DECIMAL(5,2) NOT NULL,
    "effective_from"      DATE NOT NULL,
    "account"             TEXT NOT NULL,
    "recorded_at"         TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- NULL : semé par une migration.
    "recorded_by_staff_id" TEXT,

    CONSTRAINT "accounting_activity_accounts_pkey" PRIMARY KEY ("activity_id", "vat_rate_percent", "effective_from"),
    CONSTRAINT "accounting_activity_accounts_activity_fkey" FOREIGN KEY ("activity_id")
        REFERENCES "public"."accounting_activity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "accounting_activity_accounts_rate_range" CHECK ("vat_rate_percent" >= 0 AND "vat_rate_percent" < 100),
    CONSTRAINT "accounting_activity_accounts_account_shape" CHECK ("account" ~ '^70[0-9]{4}$')
);

CREATE FUNCTION "public"."accounting_activity_accounts_immutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'accounting_activity_accounts_immutable: le compte % de l''activité % au taux % (depuis le %) est figé ; ajouter une version datée plutôt que le modifier',
        OLD."account", OLD."activity_id", OLD."vat_rate_percent", OLD."effective_from";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "accounting_activity_accounts_immutable"
    BEFORE UPDATE OR DELETE ON "public"."accounting_activity_accounts"
    FOR EACH ROW EXECUTE FUNCTION "public"."accounting_activity_accounts_immutable"();

-- L'article de la facture libre : un bien, jamais supprimé (archivé).
CREATE TABLE "public"."manual_invoice_article" (
    "id"                            TEXT NOT NULL,
    "code"                          TEXT NOT NULL,
    "label"                         TEXT NOT NULL,
    "unit_code"                     TEXT NOT NULL,
    "default_unit_price_millicents" INTEGER NOT NULL,
    "vat_rate_percent"              DECIMAL(5,2) NOT NULL,
    "activity_id"                   TEXT NOT NULL,
    "created_at"                    TIMESTAMPTZ(3) NOT NULL,
    "created_by_staff_id"           TEXT NOT NULL,
    "archived_at"                   TIMESTAMPTZ(3),

    CONSTRAINT "manual_invoice_article_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "manual_invoice_article_activity_fkey" FOREIGN KEY ("activity_id")
        REFERENCES "public"."accounting_activity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "manual_invoice_article_code_shape" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
    CONSTRAINT "manual_invoice_article_label_filled" CHECK (btrim("label") <> ''),
    CONSTRAINT "manual_invoice_article_unit_known" CHECK ("unit_code" IN ('H87', 'KGM')),
    CONSTRAINT "manual_invoice_article_price_positive" CHECK ("default_unit_price_millicents" >= 0),
    CONSTRAINT "manual_invoice_article_rate_range" CHECK ("vat_rate_percent" >= 0 AND "vat_rate_percent" < 100)
);

CREATE UNIQUE INDEX "manual_invoice_article_code_key" ON "public"."manual_invoice_article"("code");

-- La pièce libre et son activité, écrite dans la transaction de l'émission.
-- `invoice_id` est opaque : la facture appartient au bloc `invoicing`.
CREATE TABLE "public"."manual_invoice" (
    "invoice_id"  TEXT NOT NULL,
    "activity_id" TEXT NOT NULL,
    "created_at"  TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "manual_invoice_pkey" PRIMARY KEY ("invoice_id"),
    CONSTRAINT "manual_invoice_activity_fkey" FOREIGN KEY ("activity_id")
        REFERENCES "public"."accounting_activity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "manual_invoice_activity_id_idx" ON "public"."manual_invoice"("activity_id");

-- L'acheteur ponctuel : un pro hors annuaire ou un particulier. Jamais supprimé.
CREATE TABLE "public"."one_off_buyer" (
    "id"                  TEXT NOT NULL,
    "kind"                TEXT NOT NULL,
    "name"                TEXT NOT NULL,
    "legal_form"          TEXT,
    "siren"               TEXT,
    "vat_number"          TEXT,
    "address_lines"       TEXT[] NOT NULL,
    "country_code"        TEXT NOT NULL,
    "legal_entity_id"     TEXT NOT NULL,
    "ledger_choice"       TEXT NOT NULL,
    "created_at"          TIMESTAMPTZ(3) NOT NULL,
    "created_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "one_off_buyer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "one_off_buyer_kind_known" CHECK ("kind" IN ('business', 'person')),
    CONSTRAINT "one_off_buyer_ledger_choice_known" CHECK ("ledger_choice" IN ('common', 'own')),
    CONSTRAINT "one_off_buyer_name_filled" CHECK (btrim("name") <> ''),
    CONSTRAINT "one_off_buyer_country_shape" CHECK ("country_code" ~ '^[A-Z]{2}$'),
    CONSTRAINT "one_off_buyer_address_filled" CHECK (cardinality("address_lines") > 0),
    -- Un pro porte son SIREN ; un particulier n'a ni SIREN, ni TVA, ni forme.
    CONSTRAINT "one_off_buyer_kind_identity" CHECK (
        ("kind" = 'business' AND "siren" ~ '^[0-9]{9}$')
        OR ("kind" = 'person' AND "siren" IS NULL AND "vat_number" IS NULL AND "legal_form" IS NULL))
);

CREATE INDEX "one_off_buyer_legal_entity_id_idx" ON "public"."one_off_buyer"("legal_entity_id");

CREATE FUNCTION "public"."one_off_buyer_kept"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'one_off_buyer_kept: l''acheteur ponctuel % ne se supprime pas : des factures le citent', OLD."id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "one_off_buyer_kept"
    BEFORE DELETE ON "public"."one_off_buyer"
    FOR EACH ROW EXECUTE FUNCTION "public"."one_off_buyer_kept"();

-- Les réglages de la facture libre, par société émettrice. CRUD : une ligne
-- absente se lit aux défauts du code.
CREATE TABLE "public"."manual_invoice_settings" (
    "legal_entity_id"              TEXT NOT NULL,
    "payment_due_days"             INTEGER NOT NULL,
    "default_payment_choice"       TEXT NOT NULL,
    "quote_validity_days"          INTEGER NOT NULL,
    -- NULL tant que la comptabilité ne l'a pas donné : une facture à un
    -- ponctuel « clients divers » est alors refusée.
    "sundry_customers_ledger_code" TEXT,
    "updated_at"                   TIMESTAMPTZ(3) NOT NULL,
    "updated_by_staff_id"          TEXT NOT NULL,

    CONSTRAINT "manual_invoice_settings_pkey" PRIMARY KEY ("legal_entity_id"),
    CONSTRAINT "manual_invoice_settings_due_days_range" CHECK ("payment_due_days" BETWEEN 0 AND 365),
    CONSTRAINT "manual_invoice_settings_quote_validity_range" CHECK ("quote_validity_days" BETWEEN 1 AND 365),
    CONSTRAINT "manual_invoice_settings_payment_choice_known"
        CHECK ("default_payment_choice" IN ('transfer', 'link', 'on_account', 'offered')),
    CONSTRAINT "manual_invoice_settings_sundry_code_filled"
        CHECK ("sundry_customers_ledger_code" IS NULL OR btrim("sundry_customers_ledger_code") <> '')
);

-- La première activité : celle de toutes les factures de bons.
INSERT INTO "public"."accounting_activity" ("id", "name")
VALUES ('btob-sales-pf', 'BTOB - ventes PF');

INSERT INTO "public"."accounting_activity_accounts" ("activity_id", "vat_rate_percent", "effective_from", "account")
VALUES ('btob-sales-pf', 20.00, DATE '2000-01-01', '701400'),
       ('btob-sales-pf', 10.00, DATE '2000-01-01', '701401'),
       ('btob-sales-pf', 5.50, DATE '2000-01-01', '701402');
