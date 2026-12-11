-- LES CODES COMPTABLES DES CLIENTS : `payer_ledger_account`
-- (documentation/comptabilite/facturation/plan-code-comptable-client.md, C1).
--
-- Un code par client facturé (`C-LAFOLIEDOUCE`), validé par la comptabilité
-- puis figé : une raison sociale corrigée ensuite ne change pas les écritures.
--
-- ADDITIVE : une table neuve et vide, un déclencheur neuf. Aucune ligne
-- existante n'est lue ni modifiée.
--
-- Le déclencheur est par LIGNE : il refuse UPDATE et DELETE, pas TRUNCATE.
--
-- Retour arrière : `prisma/rollback/20261211160000_les_codes_comptables_des_clients.sql`.

SET lock_timeout = '5s';

CREATE TABLE "public"."payer_ledger_account" (
    "payer_company_id"     TEXT NOT NULL,
    "code"                 TEXT NOT NULL,
    "source_name"          TEXT NOT NULL,
    "siren"                TEXT NOT NULL,
    "assigned_at"          TIMESTAMPTZ(3) NOT NULL,
    "assigned_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "payer_ledger_account_pkey" PRIMARY KEY ("payer_company_id"),
    CONSTRAINT "payer_ledger_account_code_shape" CHECK ("code" ~ '^C-[A-Z0-9]+(-[0-9]+)?$')
);

CREATE UNIQUE INDEX "payer_ledger_account_code_key" ON "public"."payer_ledger_account"("code");

CREATE FUNCTION "public"."payer_ledger_account_immutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'payer_ledger_account_immutable: le code comptable % est figé, il ne se modifie ni ne s''efface', OLD."code";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payer_ledger_account_immutable"
    BEFORE UPDATE OR DELETE ON "public"."payer_ledger_account"
    FOR EACH ROW EXECUTE FUNCTION "public"."payer_ledger_account_immutable"();
