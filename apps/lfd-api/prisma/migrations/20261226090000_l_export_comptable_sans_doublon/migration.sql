-- L'EXPORT COMPTABLE SANS DOUBLON, et les comptes clients à 13 caractères
-- (documentation/comptabilite/facturation/export-comptable-ve3.md et
-- codes-comptables-des-clients.md ; décidé par Hugo le 2026-12-17).
--
-- 1. RÉÉCRIT les codes clients de plus de 13 caractères : leurs 13 premiers,
--    comme le logiciel du cabinet les a déjà coupés à l'import. L'ancien code
--    reste dans `previous_code`. Un code de 13 caractères ou moins ne bouge pas.
--    Deux codes qui se confondraient une fois coupés ARRÊTENT la migration, qui
--    les nomme : ils se fixent avec le cabinet, jamais par un script.
-- 2. ADDITIVE : deux tables neuves. `invoice_id` est la clé primaire des pièces
--    exportées : une pièce n'a qu'un export, pour toujours. Rien ne s'y modifie
--    ni ne s'y efface.
--
-- Pendant la bascule, l'image en ligne lit les codes raccourcis (l'export les
-- recopie) ; si elle fige un code trop long, le CHECK le refuse : un échec à
-- rejouer vaut mieux qu'un compte que le cabinet couperait.
--
-- 🔴 Aucun export comptable pendant la bascule : l'ancienne image en ferait un
-- sans inscrire ses pièces, et elles repartiraient dans le fichier suivant.
--
-- Retour arrière : `prisma/rollback/20261226090000_l_export_comptable_sans_doublon.sql`.

SET lock_timeout = '5s';

DO $$
DECLARE
    clashes TEXT;
BEGIN
    SELECT string_agg("codes", ' ; ') INTO clashes FROM (
        SELECT string_agg("code", ', ' ORDER BY "code") AS "codes"
          FROM "public"."payer_ledger_account"
         GROUP BY left("code", 13)
        HAVING count(*) > 1
        UNION ALL
        SELECT "code"
          FROM "public"."payer_ledger_account"
         WHERE left("code", 13) !~ '^C[A-Z0-9]+(-[0-9]+)?$'
        UNION ALL
        -- Un compte « clients divers » à couper ne doit pas devenir celui d'un client.
        SELECT 'clients divers ' || "sundry_customers_ledger_code"
          FROM "public"."manual_invoice_settings" AS "settings"
         WHERE char_length("sundry_customers_ledger_code") > 13
           AND (left("sundry_customers_ledger_code", 13) !~ '^C[A-Z0-9]+(-[0-9]+)?$'
                OR EXISTS (SELECT 1 FROM "public"."payer_ledger_account" AS "payer"
                            WHERE left("payer"."code", 13) = left("settings"."sundry_customers_ledger_code", 13)))
    ) AS "found";
    IF clashes IS NOT NULL THEN
        RAISE EXCEPTION 'codes comptables à fixer à la main avant de les couper à 13 caractères : %', clashes;
    END IF;
END $$;

ALTER TABLE "public"."payer_ledger_account" ADD COLUMN "previous_code" TEXT;
ALTER TABLE "public"."payer_ledger_account" DISABLE TRIGGER "payer_ledger_account_immutable";

UPDATE "public"."payer_ledger_account"
   SET "previous_code" = "code",
       "code" = left("code", 13)
 WHERE char_length("code") > 13;

ALTER TABLE "public"."payer_ledger_account" ENABLE TRIGGER "payer_ledger_account_immutable";
ALTER TABLE "public"."payer_ledger_account"
    ADD CONSTRAINT "payer_ledger_account_code_length" CHECK (char_length("code") <= 13);

-- Le compte « clients divers » d'une société suit la même coupe.
UPDATE "public"."manual_invoice_settings"
   SET "sundry_customers_ledger_code" = left("sundry_customers_ledger_code", 13)
 WHERE char_length("sundry_customers_ledger_code") > 13;

CREATE TABLE "public"."ledger_export" (
    "id"                  TEXT NOT NULL,
    "reference"           TEXT NOT NULL,
    "file_name"           TEXT NOT NULL,
    "legal_entity_id"     TEXT NOT NULL,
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

CREATE UNIQUE INDEX "ledger_export_reference_key" ON "public"."ledger_export"("reference");
CREATE INDEX "ledger_export_legal_entity_id_idx" ON "public"."ledger_export"("legal_entity_id");

CREATE TABLE "public"."ledger_export_piece" (
    "invoice_id"     TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "export_id"      TEXT NOT NULL,

    CONSTRAINT "ledger_export_piece_pkey" PRIMARY KEY ("invoice_id")
);

CREATE INDEX "ledger_export_piece_export_id_idx" ON "public"."ledger_export_piece"("export_id");

ALTER TABLE "public"."ledger_export_piece"
    ADD CONSTRAINT "ledger_export_piece_export_id_fkey"
    FOREIGN KEY ("export_id") REFERENCES "public"."ledger_export"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "public"."ledger_export_immutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'ledger_export_immutable: un export comptable généré ne se modifie ni ne s''efface';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ledger_export_immutable"
    BEFORE UPDATE OR DELETE ON "public"."ledger_export"
    FOR EACH ROW EXECUTE FUNCTION "public"."ledger_export_immutable"();

CREATE TRIGGER "ledger_export_piece_immutable"
    BEFORE UPDATE OR DELETE ON "public"."ledger_export_piece"
    FOR EACH ROW EXECUTE FUNCTION "public"."ledger_export_immutable"();
