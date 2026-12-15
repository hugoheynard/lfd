-- LES RÉSERVATIONS DU STOCK DE LA FOLIE SHOP — lot S2 du plan
-- documentation/folie-shop/plan-stock.md, § 5.4.
--
-- Additive : un type et une table neufs dans le schéma `folie_shop`. Rien
-- d'existant n'est lu, modifié ni resserré ; `stock_allocation.reserved`
-- (lot S1) est la colonne que ces réservations font bouger.
--
-- Une réservation part de `live` et n'en sort qu'une fois, vers `consumed`,
-- `released` ou `expired`. Le code fait chaque transition par un UPDATE
-- conditionnel (`WHERE state = 'live'`) ; le déclencheur ci-dessous refuse en
-- plus qu'une réservation terminée soit réécrite, qu'une ligne change autre
-- chose que son état, et qu'une ligne soit supprimée. Un TRUNCATE de la base
-- jetable des e2e ne le déclenche pas.
--
-- ⚠️ Retour arrière : la table et le type restent en place ; l'ancien code ne
-- les lit pas, et ne touche pas `reserved`, qui reste à zéro sans réservation.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_reservation_state" AS ENUM ('live', 'consumed', 'released', 'expired');

-- CreateTable
CREATE TABLE "folie_shop"."stock_reservation" (
    "id" TEXT NOT NULL,
    "holder_type" TEXT NOT NULL,
    "holder_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "lot_ref" TEXT NOT NULL DEFAULT 'NONE',
    "quantity" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3),
    "state" "folie_shop"."stock_reservation_state" NOT NULL DEFAULT 'live',
    "placed_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_reservation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_reservation_holder_filled" CHECK (length("holder_type") > 0 AND length("holder_id") > 0),
    CONSTRAINT "stock_reservation_quantity_positive" CHECK ("quantity" > 0),
    -- Une réservation vivante n'a pas de fin ; une terminée en a une.
    CONSTRAINT "stock_reservation_ended_when_not_live" CHECK (("state" = 'live') = ("ended_at" IS NULL)),
    CONSTRAINT "stock_reservation_expires_after_placing" CHECK ("expires_at" IS NULL OR "expires_at" > "placed_at")
);

-- CreateIndex
CREATE INDEX "stock_reservation_holder_type_holder_id_idx" ON "folie_shop"."stock_reservation"("holder_type", "holder_id");

-- CreateIndex
CREATE INDEX "stock_reservation_location_id_item_ref_lot_ref_state_idx" ON "folie_shop"."stock_reservation"("location_id", "item_ref", "lot_ref", "state");

-- CreateIndex
CREATE INDEX "stock_reservation_state_expires_at_idx" ON "folie_shop"."stock_reservation"("state", "expires_at");

-- Une réservation ne se termine qu'une fois, ne change que d'état, et ne se
-- supprime pas (§ 5.4) : une promesse tenue, rendue ou échue reste écrite.
CREATE FUNCTION "folie_shop"."stock_reservation_settles_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_reservation ne se supprime pas : une réservation se consomme, se relâche ou expire.';
  END IF;
  IF OLD."state" <> 'live' THEN
    RAISE EXCEPTION 'folie_shop.stock_reservation % est déjà terminée (%) : elle ne change plus.', OLD."id", OLD."state";
  END IF;
  IF ROW(NEW."id", NEW."holder_type", NEW."holder_id", NEW."location_id", NEW."item_ref", NEW."lot_ref", NEW."quantity", NEW."expires_at", NEW."placed_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."holder_type", OLD."holder_id", OLD."location_id", OLD."item_ref", OLD."lot_ref", OLD."quantity", OLD."expires_at", OLD."placed_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_reservation % ne change que d''état : posez une autre réservation.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_reservation_settles_once"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_reservation"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_reservation_settles_once"();
