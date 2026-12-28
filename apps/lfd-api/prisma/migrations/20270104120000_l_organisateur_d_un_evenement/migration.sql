-- L'organisateur d'un événement, et l'adresse effacée d'une livraison
-- (documentation/evenements/plan-bons-de-commande.md, § 3.1 et § 4 bis).
--
-- ADDITIVE : deux colonnes nullables sans défaut, aucune ligne réécrite. La
-- contrainte de l'acheminement se RELÂCHE : tout ce qui passait passe encore.
-- `NOT VALID` puis `VALIDATE` : la relecture des lignes ne bloque pas les écritures.
--
-- ⚠️ Un CHECK qui vaut NULL passe : chaque branche dit `IS NOT NULL` avant de
-- lire une colonne qui peut manquer.

ALTER TABLE "events"."event" ADD COLUMN "organizer_id" TEXT;
ALTER TABLE "events"."event"
  ADD CONSTRAINT "event_organizer_id_fkey"
  FOREIGN KEY ("organizer_id") REFERENCES "events"."supplier" ("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "event_organizer_id_idx" ON "events"."event" ("organizer_id");

ALTER TABLE "events"."event_order" ADD COLUMN "address_erased_at" TIMESTAMPTZ(6);

ALTER TABLE "events"."event_order" DROP CONSTRAINT "event_order_fulfillment_shape";
ALTER TABLE "events"."event_order"
  ADD CONSTRAINT "event_order_fulfillment_shape" CHECK (
    ("method" = 'pickup'
      AND "pickup_address_id" IS NOT NULL
      AND "pickup_name" IS NOT NULL
      AND "delivery_address" IS NULL
      AND "address_erased_at" IS NULL)
    OR
    ("method" = 'delivery'
      AND "pickup_address_id" IS NULL
      AND "pickup_name" IS NULL
      -- Une adresse, ou l'instant où elle a été effacée : jamais les deux ni aucun.
      AND num_nonnulls("delivery_address", "address_erased_at") = 1
      AND ("delivery_address" IS NULL OR jsonb_typeof("delivery_address") = 'object'))
  ) NOT VALID;
ALTER TABLE "events"."event_order" VALIDATE CONSTRAINT "event_order_fulfillment_shape";
