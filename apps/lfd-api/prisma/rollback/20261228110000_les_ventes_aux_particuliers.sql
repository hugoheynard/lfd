-- Retour arrière de 20261228110000_les_ventes_aux_particuliers.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- 🔴 Dès qu'UNE vente est enregistrée, NE PAS le jouer : ces tables sont la
-- seule trace de ce que la comptabilité a compté, et le code d'avant les
-- ignore. Il s'arrête donc de lui-même s'il en trouve une. Avant la première
-- vente, retirer la date de départ à l'écran suffit à tout arrêter.
--
-- Le jouer avec le retour arrière du code (`accounting/retail-sales/`,
-- `OrderRetailSaleReader`), sans quoi le solde des commandes échoue à se lire.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."retail_sale") THEN
    RAISE EXCEPTION 'des ventes sont enregistrées : garder les tables, et voir le cabinet';
  END IF;
END $$;

-- La définition de 20261025160000, sans la vente.
CREATE OR REPLACE FUNCTION "public"."orders_billable_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."billable_total_cents" IS NOT NULL
     AND (NEW."billable_subtotal_cents" IS DISTINCT FROM OLD."billable_subtotal_cents"
       OR NEW."billable_discount_cents" IS DISTINCT FROM OLD."billable_discount_cents"
       OR NEW."billable_voucher_discount_cents" IS DISTINCT FROM OLD."billable_voucher_discount_cents"
       OR NEW."billable_delivery_fee_cents" IS DISTINCT FROM OLD."billable_delivery_fee_cents"
       OR NEW."billable_late_fee_cents" IS DISTINCT FROM OLD."billable_late_fee_cents"
       OR NEW."billable_vat_cents" IS DISTINCT FROM OLD."billable_vat_cents"
       OR NEW."billable_vat_shares" IS DISTINCT FROM OLD."billable_vat_shares"
       OR NEW."billable_total_cents" IS DISTINCT FROM OLD."billable_total_cents"
       OR NEW."settled_on" IS DISTINCT FROM OLD."settled_on")
     AND (EXISTS (SELECT 1 FROM "public"."invoice_order" io WHERE io."order_id" = OLD."id")
       OR EXISTS (SELECT 1 FROM "public"."billing_statement_order" bso
                    JOIN "public"."billing_statement" bs ON bs."id" = bso."statement_id"
                   WHERE bso."order_id" = OLD."id" AND bs."status" = 'active')
       OR EXISTS (SELECT 1 FROM "public"."order_collection" oc
                   WHERE oc."order_id" = OLD."id" AND oc."state" NOT IN ('due', 'excluded'))) THEN
    RAISE EXCEPTION
      'Les montants facturables de la commande % sont engagés (facture, relevé ou prélèvement) et ne changent plus : un écart se corrige par un avoir.',
      OLD."order_number"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TABLE IF EXISTS "public"."retail_sale_movement";
DROP TABLE IF EXISTS "public"."retail_sale";
DROP TABLE IF EXISTS "public"."retail_sales_start";
DROP TABLE IF EXISTS "public"."unrecorded_retail_sale";
DROP FUNCTION IF EXISTS "public"."retail_sales_start_frozen"();
DROP FUNCTION IF EXISTS "public"."retail_sale_immutable"();
DROP FUNCTION IF EXISTS "public"."retail_sale_rates_ok"(JSONB, BIGINT, BIGINT, BIGINT);

COMMIT;
