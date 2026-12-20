-- LE JOURNAL DES VENTES DE FOLIE EVENT — lot E5.10
-- documentation/folie-event/plan-e5.md, § 12.7.
--
-- Chaque facture et chaque avoir de billets s'écrit dans un fichier que le
-- cabinet importe : le client au TTC, la vente au HT par taux, la TVA par
-- taux. Un journal propre à Folie Event, des comptes réglés par société.
--
-- - `ledger_settings` : le code du journal (sans défaut, jamais `VE3` — le
--   journal du commerce —, unique entre sociétés, figé dès qu'un fichier
--   existe), les comptes clients communs et les comptes par taux.
-- - `business_ledger_account` : le compte individuel d'une société acheteuse,
--   posé une fois, jamais modifié ni supprimé.
-- - `ledger_export` et `ledger_export_piece` : le fichier figé et ses pièces ;
--   `invoice_id` est la clé primaire, une pièce ne part qu'une fois.
-- - `purchase_ledger_account` : le compte d'une commande, écrit par le premier
--   fichier qui porte une de ses pièces ; l'avoir suit sa facture.
--
-- ⚠️ Additive : cinq tables neuves, aucun droit. Une API d'avant les ignore.

SET lock_timeout = '5s';

CREATE TABLE "folie_event"."ledger_settings" (
    "legal_entity_id"     TEXT NOT NULL,
    "journal_code"        TEXT NOT NULL,
    "person_account"      TEXT NOT NULL DEFAULT 'FEPART',
    "business_account"    TEXT NOT NULL DEFAULT 'FEPRO',
    "sales_accounts"      JSONB NOT NULL,
    "vat_accounts"        JSONB NOT NULL,
    "updated_at"          TIMESTAMPTZ(3) NOT NULL,
    "updated_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "ledger_settings_pkey" PRIMARY KEY ("legal_entity_id"),
    CONSTRAINT "ledger_settings_codes_shape" CHECK (
        "journal_code" ~ '^[A-Z0-9]{1,20}$'
        AND "person_account" ~ '^[A-Z0-9]{1,20}$'
        AND "business_account" ~ '^[A-Z0-9]{1,20}$'),
    CONSTRAINT "ledger_settings_not_commerce_journal" CHECK ("journal_code" <> 'VE3'),
    CONSTRAINT "ledger_settings_accounts_differ" CHECK ("person_account" <> "business_account"),
    CONSTRAINT "ledger_settings_lists" CHECK (
        jsonb_typeof("sales_accounts") = 'array' AND jsonb_typeof("vat_accounts") = 'array')
);

CREATE UNIQUE INDEX "ledger_settings_journal_code_key" ON "folie_event"."ledger_settings"("journal_code");

CREATE TABLE "folie_event"."business_ledger_account" (
    "legal_entity_id"    TEXT NOT NULL,
    "siren"              TEXT NOT NULL,
    "code"               TEXT NOT NULL,
    "opened_at"          TIMESTAMPTZ(3) NOT NULL,
    "opened_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "business_ledger_account_pkey" PRIMARY KEY ("legal_entity_id", "siren"),
    CONSTRAINT "business_ledger_account_siren_shape" CHECK ("siren" ~ '^[0-9]{9}$'),
    CONSTRAINT "business_ledger_account_code_shape" CHECK ("code" ~ '^[A-Z0-9]{1,20}$')
);

CREATE UNIQUE INDEX "business_ledger_account_legal_entity_id_code_key" ON "folie_event"."business_ledger_account"("legal_entity_id", "code");

CREATE TABLE "folie_event"."ledger_export" (
    "id"                  TEXT NOT NULL,
    "reference"           TEXT NOT NULL,
    "file_name"           TEXT NOT NULL,
    "legal_entity_id"     TEXT NOT NULL,
    "journal_code"        TEXT NOT NULL,
    "created_at"          TIMESTAMPTZ(3) NOT NULL,
    "created_by_staff_id" TEXT NOT NULL,
    "piece_count"         INTEGER NOT NULL,
    "net_ttc_cents"       INTEGER NOT NULL,
    "first_number"        TEXT NOT NULL,
    "last_number"         TEXT NOT NULL,
    "csv"                 TEXT NOT NULL,

    CONSTRAINT "ledger_export_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ledger_export_piece_count" CHECK ("piece_count" > 0)
);

CREATE UNIQUE INDEX "ledger_export_legal_entity_id_reference_key" ON "folie_event"."ledger_export"("legal_entity_id", "reference");

CREATE TABLE "folie_event"."ledger_export_piece" (
    "invoice_id"     TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "export_id"      TEXT NOT NULL,

    CONSTRAINT "ledger_export_piece_pkey" PRIMARY KEY ("invoice_id")
);

CREATE INDEX "ledger_export_piece_export_id_idx" ON "folie_event"."ledger_export_piece"("export_id");

ALTER TABLE "folie_event"."ledger_export_piece"
    ADD CONSTRAINT "ledger_export_piece_export_id_fkey"
    FOREIGN KEY ("export_id") REFERENCES "folie_event"."ledger_export"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "folie_event"."purchase_ledger_account" (
    "purchase_id"     TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "account"         TEXT NOT NULL,
    "export_id"       TEXT NOT NULL,

    CONSTRAINT "purchase_ledger_account_pkey" PRIMARY KEY ("purchase_id")
);

CREATE FUNCTION "folie_event"."ledger_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.% ne se modifie ni ne se supprime : ce qui est parti au journal reste.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "ledger_export_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."ledger_export"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ledger_kept"();

CREATE TRIGGER "ledger_export_piece_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."ledger_export_piece"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ledger_kept"();

CREATE TRIGGER "business_ledger_account_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."business_ledger_account"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ledger_kept"();

CREATE TRIGGER "purchase_ledger_account_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."purchase_ledger_account"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ledger_kept"();

-- Les réglages ne se suppriment pas, et leur journal se fige au premier fichier.
CREATE FUNCTION "folie_event"."ledger_settings_guarded"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.ledger_settings ne se supprime pas : réglez-les autrement.';
  END IF;
  IF NEW."journal_code" IS DISTINCT FROM OLD."journal_code" AND EXISTS (
      SELECT 1 FROM "folie_event"."ledger_export" WHERE "legal_entity_id" = OLD."legal_entity_id") THEN
    RAISE EXCEPTION 'folie_event.ledger_settings : le code du journal est figé dès qu''un fichier existe.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ledger_settings_guarded"
  BEFORE UPDATE OR DELETE ON "folie_event"."ledger_settings"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ledger_settings_guarded"();
