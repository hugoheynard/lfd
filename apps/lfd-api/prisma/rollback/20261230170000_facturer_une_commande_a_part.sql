-- Retour arrière de 20261230170000_facturer_une_commande_a_part.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Le retour arrière est d'abord celui du code seul : le code d'avant ignore les
-- deux colonnes et émet encore.
--
-- 🔴 Dès qu'UNE issue porte une commande à part, émise ou refusée, NE PAS le
-- jouer : sans la colonne, deux issues d'un même payeur entreraient en
-- collision, et une facture à part se lirait comme la facture habituelle du
-- client. Il s'arrête de lui-même. On corrige alors en avançant.
--
-- Les marques posées sur les commandes sont perdues avec leur colonne : elles
-- repartent sur la facture habituelle de leur client.

BEGIN;

SET LOCAL lock_timeout = '5s';

LOCK TABLE "public"."invoice_monthly_outcome" IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."invoice_monthly_outcome" WHERE "separate_order_id" <> '') THEN
    RAISE EXCEPTION 'facturer_une_commande_a_part : une issue porte une commande à part, la clé ne se rétrécit plus.';
  END IF;
END $$;

ALTER TABLE "public"."invoice_monthly_outcome"
    DROP CONSTRAINT "invoice_monthly_outcome_pkey",
    ADD CONSTRAINT "invoice_monthly_outcome_pkey"
        PRIMARY KEY (
            "legal_entity_id",
            "period_closes_at",
            "payer_company_id",
            "mandate_id",
            "budget_commitment_number",
            "budget_commitment_service_code"
        );

ALTER TABLE "public"."invoice_monthly_outcome" DROP COLUMN "separate_order_id";
ALTER TABLE "public"."orders" DROP COLUMN "separate_invoice_order_id";

COMMIT;
