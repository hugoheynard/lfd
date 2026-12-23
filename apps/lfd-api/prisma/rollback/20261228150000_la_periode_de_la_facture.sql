-- Retour arrière de 20261228150000_la_periode_de_la_facture.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- 🔴 Dès qu'UNE facture porte sa période, NE PAS le jouer : elle est imprimée sur
-- la pièce, et une facture émise ne change plus. Il s'arrête de lui-même. Retirer
-- le code suffit : les colonnes facultatives ne gênent personne.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."invoice" WHERE "billing_period_start" IS NOT NULL) THEN
    RAISE EXCEPTION 'des factures portent leur période : garder les colonnes';
  END IF;
END $$;

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_billing_period";
ALTER TABLE "public"."invoice"
    DROP COLUMN "billing_period_start",
    DROP COLUMN "billing_period_end";

COMMIT;
