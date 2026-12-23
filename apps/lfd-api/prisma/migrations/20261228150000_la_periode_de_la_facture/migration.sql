-- LA PÉRIODE D'UNE FACTURE PÉRIODIQUE
-- (documentation/comptabilite/facturation/facture-emise.md, « La période sur la
-- facture » ; décidé par Hugo le 2026-12-22).
--
-- `invoice.billing_period_start` / `billing_period_end` : le premier et le dernier
-- jour inclus de la période du payeur, figés à l'émission. Imprimés sur la
-- première page (BT-73 et BT-74 du Factur-X). Les deux ou aucun, dans l'ordre, et
-- jamais sur un avoir.
--
-- Aucune ligne réécrite : les pièces présentes restent à NULL, et se relisent
-- comme hier. Le déclencheur `invoice_immutable` compare la ligne entière
-- (`to_jsonb`) : il couvre les deux colonnes sans être touché.
--
-- ADDITIVE : deux colonnes vides, une contrainte vraie sur toutes les lignes,
-- posée NOT VALID puis validée. Aucun droit accordé. L'image en ligne les ignore.
--
-- Retour arrière : `prisma/rollback/20261228150000_la_periode_de_la_facture.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice"
    ADD COLUMN "billing_period_start" DATE,
    ADD COLUMN "billing_period_end" DATE;

ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_billing_period" CHECK (
        ("billing_period_start" IS NULL AND "billing_period_end" IS NULL)
        OR ("billing_period_start" IS NOT NULL
            AND "billing_period_end" IS NOT NULL
            AND "billing_period_start" <= "billing_period_end"
            AND "type" = '380')
    ) NOT VALID;

ALTER TABLE "public"."invoice" VALIDATE CONSTRAINT "invoice_billing_period";
