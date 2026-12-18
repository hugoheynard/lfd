-- Retour arrière de 20261226120100_la_forme_du_reglement_hors_systeme.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Refuse si une commande porte un lieu neuf : le CHECK du no-show remis
-- (`shop_till` seulement) la refuserait, et les colonnes de l'application
-- tierce emporteraient sa trace.
BEGIN;

DO $$
DECLARE
  used BIGINT;
BEGIN
  SELECT count(*) INTO used FROM "public"."orders"
   WHERE "settlement_venue"::text IN ('shop_till_prepaid', 'third_party_app');
  IF used > 0 THEN
    RAISE EXCEPTION 'Retour arrière refusé : % commande(s) se règlent prépayées en boutique ou par une application tierce.', used;
  END IF;
END;
$$;

ALTER TABLE "public"."orders"
  DROP CONSTRAINT IF EXISTS "orders_no_show_outside_us";
ALTER TABLE "public"."orders"
  ADD CONSTRAINT "orders_no_show_shop_till" CHECK (
    "status" <> 'no_show'
    OR ("settlement_venue" IS NOT NULL AND "settlement_venue" = 'shop_till')
  );

DROP TRIGGER IF EXISTS "orders_settlement_venue_frozen" ON "public"."orders";
DROP FUNCTION IF EXISTS "public"."orders_settlement_outside_us_frozen"();
CREATE TRIGGER "orders_settlement_venue_frozen"
  BEFORE UPDATE OF "settlement_venue", "payment_status" ON "public"."orders"
  FOR EACH ROW EXECUTE FUNCTION "public"."orders_settlement_venue_frozen"();

ALTER TABLE "public"."orders" DROP CONSTRAINT IF EXISTS "orders_third_party_shape";
ALTER TABLE "public"."orders"
  DROP COLUMN IF EXISTS "third_party_order_reference",
  DROP COLUMN IF EXISTS "third_party_app_name",
  DROP COLUMN IF EXISTS "third_party_app_id";

COMMIT;
