-- FACTURER UNE COMMANDE À PART
-- (documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md, § 4.1).
--
-- Une commande au compte mise à part fait sa propre facture à la clôture de
-- son payeur, avec ses compléments. La clé d'une facture dans sa période
-- devient (payeur, mandat, numéro d'engagement, code service, commande à part).
--
-- ADDITIVE :
--   · `orders.separate_invoice_order_id` : nullable, l'identifiant de la
--     commande qui donne sa facture à part — le sien pour la commande mise à
--     part, celui de l'origine pour ses compléments et son reliquat. NULL =
--     la facture habituelle du client, le cas de toute commande d'avant.
--   · `invoice_monthly_outcome.separate_order_id` : NOT NULL DEFAULT '' (la
--     chaîne vide = la facture habituelle, comme `mandate_id`), et la clé
--     primaire ÉLARGIE de cette colonne — une contrainte relâchée, aucune
--     resserrée (même geste que `20261118160000_l_engagement_budgetaire`).
--     `ADD COLUMN … DEFAULT` ne réécrit aucune ligne et ne déclenche pas
--     `invoice_monthly_outcome_final`.
-- Aucun droit accordé à un rôle.
--
-- 🔴 Le code en service pendant la migration écrit l'issue sans nommer la clé
-- primaire (`PrismaMonthlyInvoiceOutcomes.recordIssued`) : il émet encore une
-- fois la clé élargie.
--
-- Retour arrière : `prisma/rollback/20261230170000_facturer_une_commande_a_part.sql`.
SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
    ADD COLUMN "separate_invoice_order_id" TEXT;

ALTER TABLE "public"."invoice_monthly_outcome"
    ADD COLUMN "separate_order_id" TEXT NOT NULL DEFAULT '';

ALTER TABLE "public"."invoice_monthly_outcome"
    DROP CONSTRAINT "invoice_monthly_outcome_pkey",
    ADD CONSTRAINT "invoice_monthly_outcome_pkey"
        PRIMARY KEY (
            "legal_entity_id",
            "period_closes_at",
            "payer_company_id",
            "mandate_id",
            "budget_commitment_number",
            "budget_commitment_service_code",
            "separate_order_id"
        );
