-- LES VENTES AUX PARTICULIERS DANS L'EXPORT COMPTABLE
-- (documentation/comptabilite/facturation/plan-factures-des-particuliers.md,
-- § 2.5 ; décidé par Hugo le 2026-12-22).
--
-- 1. S'ARRÊTE si un client, ou un compte « clients divers », porte déjà le code
--    `CLFCCLIENPART` : c'est le compte commun des particuliers. Il se règle
--    alors avec le cabinet, jamais par un script. S'arrête aussi si une activité
--    porte déjà le nom ou l'identifiant de celle qu'elle sème.
-- 2. UNE TABLE NEUVE, `ledger_export_retail_entry` : l'identifiant de la vente
--    ou du mouvement en clé primaire, donc un seul fichier pour toujours. Rien ne
--    s'y modifie ni ne s'y efface, comme `ledger_export_piece`.
-- 3. SÈME l'activité « BTOC - ventes PF » et ses trois comptes de produit.
-- 4. ÉLARGIT `one_off_buyer.ledger_choice` à `retail` : l'acheteur d'une facture
--    dont la vente est déjà comptée. Aucune ligne ne le porte encore.
-- 5. REFUSE qu'une facture à cet acheteur, ou son avoir, entre dans un fichier :
--    sa vente y est déjà.
--
-- ADDITIVE : aucune ligne existante écrite, aucun droit accordé. L'image en
-- ligne ignore la table neuve et n'écrit jamais `retail`.
--
-- Retour arrière : `prisma/rollback/20261228120000_les_ventes_dans_l_export_comptable.sql`.

SET lock_timeout = '5s';

DO $$
DECLARE
    holders TEXT;
BEGIN
    SELECT string_agg("holder", ' ; ') INTO holders FROM (
        SELECT 'client « ' || "source_name" || ' »' AS "holder"
          FROM "public"."payer_ledger_account"
         WHERE "code" = 'CLFCCLIENPART'
        UNION ALL
        SELECT 'clients divers de la société ' || "legal_entity_id"
          FROM "public"."manual_invoice_settings"
         WHERE "sundry_customers_ledger_code" = 'CLFCCLIENPART'
    ) AS "found";
    IF holders IS NOT NULL THEN
        RAISE EXCEPTION 'le code CLFCCLIENPART, réservé aux ventes aux particuliers, est déjà pris : %. Choisir un autre code avec le cabinet avant de relancer la migration', holders;
    END IF;
    IF EXISTS (SELECT 1 FROM "public"."accounting_activity"
                WHERE "id" = 'btoc-sales-pf' OR "name" = 'BTOC - ventes PF') THEN
        RAISE EXCEPTION 'une activité « BTOC - ventes PF » existe déjà : la renommer avant de relancer la migration';
    END IF;
END $$;

CREATE TABLE "public"."ledger_export_retail_entry" (
    "entry_id"  TEXT NOT NULL,
    "export_id" TEXT NOT NULL,

    CONSTRAINT "ledger_export_retail_entry_pkey" PRIMARY KEY ("entry_id")
);

CREATE INDEX "ledger_export_retail_entry_export_id_idx" ON "public"."ledger_export_retail_entry"("export_id");

ALTER TABLE "public"."ledger_export_retail_entry"
    ADD CONSTRAINT "ledger_export_retail_entry_export_id_fkey"
    FOREIGN KEY ("export_id") REFERENCES "public"."ledger_export"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TRIGGER "ledger_export_retail_entry_immutable"
    BEFORE UPDATE OR DELETE ON "public"."ledger_export_retail_entry"
    FOR EACH ROW EXECUTE FUNCTION "public"."ledger_export_immutable"();

INSERT INTO "public"."accounting_activity" ("id", "name")
VALUES ('btoc-sales-pf', 'BTOC - ventes PF');

INSERT INTO "public"."accounting_activity_accounts" ("activity_id", "vat_rate_percent", "effective_from", "account")
VALUES ('btoc-sales-pf', 20.00, DATE '2000-01-01', '701410'),
       ('btoc-sales-pf', 10.00, DATE '2000-01-01', '701411'),
       ('btoc-sales-pf', 5.50, DATE '2000-01-01', '701412');

ALTER TABLE "public"."one_off_buyer"
    DROP CONSTRAINT "one_off_buyer_ledger_choice_known",
    ADD CONSTRAINT "one_off_buyer_ledger_choice_known"
        CHECK ("ledger_choice" IN ('common', 'own', 'retail'));

-- L'avoir porte l'acheteur de sa facture ; la facture corrigée est relue aussi.
CREATE FUNCTION "public"."ledger_export_piece_not_retail"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (
        SELECT 1
          FROM "public"."invoice" piece
          LEFT JOIN "public"."invoice" corrected ON corrected."id" = piece."corrects_invoice_id"
          JOIN "public"."one_off_buyer" buyer
            ON buyer."id" IN (piece."payer_company_id", corrected."payer_company_id")
         WHERE piece."id" = NEW."invoice_id"
           AND buyer."ledger_choice" = 'retail'
    ) THEN
        RAISE EXCEPTION 'ledger_export_piece_not_retail: la pièce % facture une vente à un particulier, que l''export compte déjà', NEW."invoice_number"
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "ledger_export_piece_not_retail"
    BEFORE INSERT ON "public"."ledger_export_piece"
    FOR EACH ROW EXECUTE FUNCTION "public"."ledger_export_piece_not_retail"();
