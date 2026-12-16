-- LE RÉASSORT DES BOUTIQUES, LES RETARDS DE TRANSFERT, L'INVENTAIRE TOURNANT ET
-- LE COMPTAGE SANS RÉSEAU — lot S8 du plan documentation/folie-shop/plan-stock.md,
-- § 6, § 10.1, § 10.2 et § 10.4.
--
-- Additive : un type, six tables neuves, et deux colonnes nullables sur les
-- lignes et les saisies d'inventaire. Aucune donnée existante n'est lue ni
-- réécrite, aucun droit n'est accordé. Les clés étrangères restent dans le
-- sous-contexte du stock.
--
-- Un inventaire validé avant cette migration n'est pas repris dans
-- `stock_last_count` : ses articles se lisent « jamais comptés », et
-- l'inventaire tournant les propose une fois de trop plutôt que pas du tout.
--
-- ⚠️ Retour arrière : tout reste en place, l'ancien code ne le lit pas. Une
-- ligne marquée `moved` par une lecture ancienne reste « à recompter » pour lui
-- aussi.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_count_recount_reason" AS ENUM ('moved_since_reading');

-- AlterTable
ALTER TABLE "folie_shop"."stock_count_line" ADD COLUMN "recount_reason" "folie_shop"."stock_count_recount_reason";

-- AlterTable
ALTER TABLE "folie_shop"."stock_count_entry" ADD COLUMN "age_seconds" INTEGER;

-- CreateTable
CREATE TABLE "folie_shop"."stock_replenishment_rule" (
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "minimum" INTEGER NOT NULL,
    "target" INTEGER NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_replenishment_rule_pkey" PRIMARY KEY ("location_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer_lateness_notice" (
    "transfer_id" TEXT NOT NULL,
    "expected_arrival_on" DATE NOT NULL,
    "noticed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_transfer_lateness_notice_pkey" PRIMARY KEY ("transfer_id","expected_arrival_on")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_pick_change" (
    "transfer_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_pick_change_pkey" PRIMARY KEY ("transfer_id","bin_id","item_ref","changed_at")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_count_cadence" (
    "id" TEXT NOT NULL,
    "a_months" INTEGER NOT NULL,
    "b_months" INTEGER NOT NULL,
    "c_months" INTEGER NOT NULL,

    CONSTRAINT "stock_count_cadence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_last_count" (
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "count_id" TEXT NOT NULL,
    "counted_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_last_count_pkey" PRIMARY KEY ("location_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_doubt" (
    "id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "raised_at" TIMESTAMPTZ(3) NOT NULL,
    "last_raised_at" TIMESTAMPTZ(3) NOT NULL,
    "settled_at" TIMESTAMPTZ(3),
    "settled_by_count_id" TEXT,

    CONSTRAINT "stock_doubt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_pick_change_bin_id_item_ref_changed_at_idx" ON "folie_shop"."stock_pick_change"("bin_id", "item_ref", "changed_at");

-- CreateIndex
CREATE INDEX "stock_doubt_location_id_item_ref_idx" ON "folie_shop"."stock_doubt"("location_id", "item_ref");

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_replenishment_rule" ADD CONSTRAINT "stock_replenishment_rule_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer_lateness_notice" ADD CONSTRAINT "stock_transfer_lateness_notice_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_shop"."stock_transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_pick_change" ADD CONSTRAINT "stock_pick_change_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_shop"."stock_transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_last_count" ADD CONSTRAINT "stock_last_count_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_last_count" ADD CONSTRAINT "stock_last_count_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "folie_shop"."stock_count"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_doubt" ADD CONSTRAINT "stock_doubt_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_doubt" ADD CONSTRAINT "stock_doubt_settled_by_count_id_fkey" FOREIGN KEY ("settled_by_count_id") REFERENCES "folie_shop"."stock_count"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."stock_replenishment_rule"
  ADD CONSTRAINT "stock_replenishment_rule_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_replenishment_rule_levels" CHECK ("minimum" >= 0 AND "minimum" <= "target");

ALTER TABLE "folie_shop"."stock_count_cadence"
  ADD CONSTRAINT "stock_count_cadence_single" CHECK ("id" = 'company'),
  ADD CONSTRAINT "stock_count_cadence_ordered" CHECK (
    "a_months" >= 1 AND "a_months" <= "b_months" AND "b_months" <= "c_months"
  );

-- Une raison de recompter ne se lit que sur une ligne à recompter.
ALTER TABLE "folie_shop"."stock_count_line"
  ADD CONSTRAINT "stock_count_line_recount_reason_moved" CHECK (
    "recount_reason" IS NULL OR "moved"
  );

ALTER TABLE "folie_shop"."stock_count_entry"
  ADD CONSTRAINT "stock_count_entry_age_not_negative" CHECK (
    "age_seconds" IS NULL OR "age_seconds" >= 0
  );

ALTER TABLE "folie_shop"."stock_doubt"
  ADD CONSTRAINT "stock_doubt_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_doubt_settled_by_count" CHECK (
    ("settled_at" IS NULL) = ("settled_by_count_id" IS NULL)
  ),
  ADD CONSTRAINT "stock_doubt_raised_in_order" CHECK ("last_raised_at" >= "raised_at");

-- Un article n'a qu'un doute ouvert par entrepôt (§ 10.4).
CREATE UNIQUE INDEX "stock_doubt_single_open"
  ON "folie_shop"."stock_doubt"("location_id", "item_ref") WHERE "settled_at" IS NULL;

-- Ce qu'un carton a pris ou rendu ne se réécrit pas.
CREATE TRIGGER "stock_pick_change_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_pick_change"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

-- Un doute se lève une fois ; il ne se rouvre ni ne s'efface (§ 10.4).
CREATE FUNCTION "folie_shop"."stock_doubt_settled_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_doubt ne s''efface pas : un inventaire le lève.';
  END IF;
  IF OLD."settled_at" IS NOT NULL
     OR ROW(NEW."id", NEW."location_id", NEW."item_ref", NEW."raised_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."location_id", OLD."item_ref", OLD."raised_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_doubt % est levé ou garde son article.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_doubt_settled_once"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_doubt"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_doubt_settled_once"();
