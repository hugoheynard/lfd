-- RETOUR ARRIÈRE de 20270104120000_l_organisateur_d_un_evenement
-- (documentation/evenements/plan-bons-de-commande.md, § 4 bis).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main. Redéployer d'abord le code d'avant.
--
-- À jouer avant ceux de `20270104110000` et `20270104100000`.
--
-- 🔴 Refuse si un organisateur est choisi ou une adresse effacée : le code d'avant
-- ne sait pas lire une livraison sans adresse. Tout tient dans un seul bloc : un
-- refus ne change rien, même joué sans `ON_ERROR_STOP`.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "events"."event" WHERE "organizer_id" IS NOT NULL)
    OR EXISTS (SELECT 1 FROM "events"."event_order" WHERE "address_erased_at" IS NOT NULL) THEN
    RAISE EXCEPTION 'Retour arrière refusé : un organisateur est choisi, ou une adresse est effacée.';
  END IF;

  ALTER TABLE "events"."event" DROP COLUMN "organizer_id";
  ALTER TABLE "events"."event_order" DROP CONSTRAINT "event_order_fulfillment_shape";
  ALTER TABLE "events"."event_order" DROP COLUMN "address_erased_at";
  ALTER TABLE "events"."event_order"
    ADD CONSTRAINT "event_order_fulfillment_shape" CHECK (
      ("method" = 'pickup'
        AND "pickup_address_id" IS NOT NULL
        AND "pickup_name" IS NOT NULL
        AND "delivery_address" IS NULL)
      OR
      ("method" = 'delivery'
        AND "delivery_address" IS NOT NULL
        AND jsonb_typeof("delivery_address") = 'object'
        AND "pickup_address_id" IS NULL
        AND "pickup_name" IS NULL)
    );
END $$;
