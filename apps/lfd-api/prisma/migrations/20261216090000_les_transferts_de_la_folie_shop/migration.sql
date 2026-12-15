-- LES TRANSFERTS DE LA FOLIE SHOP — lot S6 du plan
-- documentation/folie-shop/plan-stock.md, § 5.7 et § 6.
--
-- Additive : trois types et six tables neufs dans le schéma `folie_shop`.
-- Aucune donnée existante n'est lue ni réécrite, aucune table existante n'est
-- modifiée, aucun droit n'est accordé. Deux clés étrangères visent
-- `stock_location`, une table du même sous-contexte.
--
-- Les contraintes et les déclencheurs tiennent ce que le domaine tient : les
-- dates suivent l'état ; un transfert ne saute aucune étape ; ses lignes ne
-- changent qu'au brouillon, son prélèvement qu'une fois préparé, son compté
-- d'arrivée qu'une fois expédié ; réceptionné ou annulé, il est figé ; une
-- lecture ne s'efface pas. Un TRUNCATE de la base jetable des e2e ne les
-- déclenche pas.
--
-- ⚠️ Retour arrière : les tables et les types restent en place, l'ancien code
-- ne les lit pas. Mais un transfert expédié a ses pièces au transit, et
-- l'ancien code n'a aucun geste pour les réceptionner : réceptionner ce qui
-- est en route avant de revenir en arrière.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_transfer_status" AS ENUM ('draft', 'prepared', 'shipped', 'received', 'cancelled');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_transfer_phase" AS ENUM ('picking', 'arrival');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_transfer_loss_reason" AS ENUM ('lost_in_transit');

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer_counter" (
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "stock_transfer_counter_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "origin_id" TEXT NOT NULL,
    "destination_id" TEXT NOT NULL,
    "status" "folie_shop"."stock_transfer_status" NOT NULL DEFAULT 'draft',
    "expected_arrival_on" DATE,
    "receiving_bin_id" TEXT,
    "drafted_at" TIMESTAMPTZ(3) NOT NULL,
    "prepared_at" TIMESTAMPTZ(3),
    "shipped_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer_line" (
    "transfer_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "received" INTEGER,
    "lost" INTEGER,
    "loss_reason" "folie_shop"."stock_transfer_loss_reason",

    CONSTRAINT "stock_transfer_line_pkey" PRIMARY KEY ("transfer_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer_pick" (
    "transfer_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "stock_transfer_pick_pkey" PRIMARY KEY ("transfer_id","bin_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer_count" (
    "transfer_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "counted" INTEGER NOT NULL,

    CONSTRAINT "stock_transfer_count_pkey" PRIMARY KEY ("transfer_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_transfer_scan" (
    "transfer_id" TEXT NOT NULL,
    "phase" "folie_shop"."stock_transfer_phase" NOT NULL,
    "scan_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "bin_id" TEXT,
    "item_ref" TEXT,
    "scanned_at" TIMESTAMPTZ(3) NOT NULL,
    "dismissed_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_transfer_scan_pkey" PRIMARY KEY ("transfer_id","phase","scan_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_reference_key" ON "folie_shop"."stock_transfer"("reference");

-- CreateIndex
CREATE INDEX "stock_transfer_status_expected_arrival_on_idx" ON "folie_shop"."stock_transfer"("status", "expected_arrival_on");

-- CreateIndex
CREATE INDEX "stock_transfer_origin_id_status_idx" ON "folie_shop"."stock_transfer"("origin_id", "status");

-- CreateIndex
CREATE INDEX "stock_transfer_destination_id_status_idx" ON "folie_shop"."stock_transfer"("destination_id", "status");

-- CreateIndex
CREATE INDEX "stock_transfer_line_item_ref_idx" ON "folie_shop"."stock_transfer_line"("item_ref");

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer" ADD CONSTRAINT "stock_transfer_origin_id_fkey" FOREIGN KEY ("origin_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer" ADD CONSTRAINT "stock_transfer_destination_id_fkey" FOREIGN KEY ("destination_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer_line" ADD CONSTRAINT "stock_transfer_line_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_shop"."stock_transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer_pick" ADD CONSTRAINT "stock_transfer_pick_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_shop"."stock_transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer_count" ADD CONSTRAINT "stock_transfer_count_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_shop"."stock_transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_transfer_scan" ADD CONSTRAINT "stock_transfer_scan_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_shop"."stock_transfer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."stock_transfer_counter"
  ADD CONSTRAINT "stock_transfer_counter_last_positive" CHECK ("last" > 0);

ALTER TABLE "folie_shop"."stock_transfer"
  ADD CONSTRAINT "stock_transfer_reference_shape" CHECK ("reference" ~ '^TR-[0-9]{4}-[0-9]{4,}$'),
  ADD CONSTRAINT "stock_transfer_two_ends" CHECK ("origin_id" <> "destination_id"),
  ADD CONSTRAINT "stock_transfer_dates_by_status" CHECK (
    ("status" = 'draft' AND "prepared_at" IS NULL AND "shipped_at" IS NULL
      AND "received_at" IS NULL AND "cancelled_at" IS NULL)
    OR ("status" = 'prepared' AND "prepared_at" IS NOT NULL AND "shipped_at" IS NULL
      AND "received_at" IS NULL AND "cancelled_at" IS NULL)
    OR ("status" = 'shipped' AND "prepared_at" IS NOT NULL AND "shipped_at" IS NOT NULL
      AND "received_at" IS NULL AND "cancelled_at" IS NULL)
    OR ("status" = 'received' AND "prepared_at" IS NOT NULL AND "shipped_at" IS NOT NULL
      AND "received_at" IS NOT NULL AND "cancelled_at" IS NULL)
    OR ("status" = 'cancelled' AND "shipped_at" IS NULL
      AND "received_at" IS NULL AND "cancelled_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "stock_transfer_expected_once_shipped" CHECK (
    "status" NOT IN ('shipped', 'received') OR "expected_arrival_on" IS NOT NULL
  ),
  ADD CONSTRAINT "stock_transfer_bin_once_received" CHECK (
    ("status" = 'received') = ("receiving_bin_id" IS NOT NULL)
  );

ALTER TABLE "folie_shop"."stock_transfer_line"
  ADD CONSTRAINT "stock_transfer_line_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_transfer_line_position_positive" CHECK ("position" > 0),
  ADD CONSTRAINT "stock_transfer_line_quantity_positive" CHECK ("quantity" > 0),
  -- Un NULL rendrait la comparaison inconnue, donc acceptée : chaque cas dit
  -- ses NULL.
  ADD CONSTRAINT "stock_transfer_line_received_complete" CHECK (
    ("received" IS NULL AND "lost" IS NULL AND "loss_reason" IS NULL)
    OR ("received" IS NOT NULL AND "lost" IS NOT NULL
      AND "received" >= 0 AND "lost" >= 0 AND "received" + "lost" = "quantity"
      AND ("lost" > 0) = ("loss_reason" IS NOT NULL))
  );

ALTER TABLE "folie_shop"."stock_transfer_pick"
  ADD CONSTRAINT "stock_transfer_pick_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_transfer_pick_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "folie_shop"."stock_transfer_count"
  ADD CONSTRAINT "stock_transfer_count_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_transfer_count_not_negative" CHECK ("counted" >= 0);

ALTER TABLE "folie_shop"."stock_transfer_scan"
  ADD CONSTRAINT "stock_transfer_scan_id_filled" CHECK (length("scan_id") BETWEEN 1 AND 64),
  ADD CONSTRAINT "stock_transfer_scan_bin_by_phase" CHECK (
    ("phase" = 'picking') = ("bin_id" IS NOT NULL)
  ),
  ADD CONSTRAINT "stock_transfer_scan_dismissed_unknown" CHECK (
    "dismissed_at" IS NULL OR "item_ref" IS NULL
  );

-- Un transfert garde son trajet et ne saute aucune étape (§ 5.7).
CREATE FUNCTION "folie_shop"."stock_transfer_steps"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_transfer ne se supprime pas : il s''annule.';
  END IF;
  IF OLD."status" IN ('received', 'cancelled') THEN
    RAISE EXCEPTION 'folie_shop.stock_transfer % est terminé : il ne change plus.', OLD."reference";
  END IF;
  IF ROW(NEW."id", NEW."reference", NEW."origin_id", NEW."destination_id", NEW."drafted_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."reference", OLD."origin_id", OLD."destination_id", OLD."drafted_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_transfer % garde son numéro et son trajet.', OLD."reference";
  END IF;
  IF NEW."status" <> OLD."status" AND NOT (
    (OLD."status" = 'draft' AND NEW."status" IN ('prepared', 'cancelled'))
    OR (OLD."status" = 'prepared' AND NEW."status" IN ('draft', 'shipped', 'cancelled'))
    OR (OLD."status" = 'shipped' AND NEW."status" = 'received')
  ) THEN
    RAISE EXCEPTION 'folie_shop.stock_transfer % ne passe pas de % à %.', OLD."reference", OLD."status", NEW."status";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_transfer_steps"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_transfer"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_transfer_steps"();

-- Une ligne change au brouillon ; ce qui est arrivé s'y écrit une fois, à la
-- réception d'un transfert expédié.
CREATE FUNCTION "folie_shop"."stock_transfer_line_open"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  transfer_status "folie_shop"."stock_transfer_status";
BEGIN
  SELECT "status" INTO transfer_status FROM "folie_shop"."stock_transfer"
   WHERE "id" = COALESCE(NEW."transfer_id", OLD."transfer_id");
  IF transfer_status = 'draft' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF transfer_status = 'shipped'
       AND ROW(NEW."transfer_id", NEW."item_ref", NEW."position", NEW."quantity")
       IS NOT DISTINCT FROM
       ROW(OLD."transfer_id", OLD."item_ref", OLD."position", OLD."quantity") THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'folie_shop.stock_transfer_line : le transfert est %, ses lignes sont figées.', transfer_status;
END;
$$;

CREATE TRIGGER "stock_transfer_line_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_transfer_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_transfer_line_open"();

-- On prélève un transfert préparé ; au brouillon, retirer une ligne retire ce
-- qui en était pris.
CREATE FUNCTION "folie_shop"."stock_transfer_pick_open"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  transfer_status "folie_shop"."stock_transfer_status";
BEGIN
  SELECT "status" INTO transfer_status FROM "folie_shop"."stock_transfer"
   WHERE "id" = COALESCE(NEW."transfer_id", OLD."transfer_id");
  IF transfer_status = 'prepared' OR (transfer_status = 'draft' AND TG_OP = 'DELETE') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'folie_shop.stock_transfer_pick : le transfert est %, son prélèvement est figé.', transfer_status;
END;
$$;

CREATE TRIGGER "stock_transfer_pick_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_transfer_pick"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_transfer_pick_open"();

-- L'arrivée se compte sur un transfert expédié.
CREATE FUNCTION "folie_shop"."stock_transfer_count_open"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  transfer_status "folie_shop"."stock_transfer_status";
BEGIN
  SELECT "status" INTO transfer_status FROM "folie_shop"."stock_transfer"
   WHERE "id" = COALESCE(NEW."transfer_id", OLD."transfer_id");
  IF transfer_status = 'shipped' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'folie_shop.stock_transfer_count : le transfert est %, son compté ne change pas.', transfer_status;
END;
$$;

CREATE TRIGGER "stock_transfer_count_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_transfer_count"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_transfer_count_open"();

-- Une lecture s'écrit une fois, pendant son comptage ; un code inconnu
-- s'écarte, une fois (§ 6).
CREATE FUNCTION "folie_shop"."stock_transfer_scan_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  transfer_status "folie_shop"."stock_transfer_status";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_transfer_scan ne s''efface pas : corrigez le compté à la main.';
  END IF;
  SELECT "status" INTO transfer_status FROM "folie_shop"."stock_transfer"
   WHERE "id" = NEW."transfer_id";
  IF NOT ((NEW."phase" = 'picking' AND transfer_status = 'prepared')
       OR (NEW."phase" = 'arrival' AND transfer_status = 'shipped')) THEN
    RAISE EXCEPTION 'folie_shop.stock_transfer_scan : le transfert est %, ce comptage est fermé.', transfer_status;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD."dismissed_at" IS NOT NULL OR NEW."dismissed_at" IS NULL
       OR ROW(NEW."transfer_id", NEW."phase", NEW."scan_id", NEW."code", NEW."bin_id", NEW."item_ref", NEW."scanned_at")
       IS DISTINCT FROM
       ROW(OLD."transfer_id", OLD."phase", OLD."scan_id", OLD."code", OLD."bin_id", OLD."item_ref", OLD."scanned_at") THEN
      RAISE EXCEPTION 'folie_shop.stock_transfer_scan ne change pas : corrigez le compté à la main.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_transfer_scan_kept"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_transfer_scan"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_transfer_scan_kept"();
