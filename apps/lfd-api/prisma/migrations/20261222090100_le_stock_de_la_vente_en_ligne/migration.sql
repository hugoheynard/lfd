-- LE STOCK DE LA VENTE EN LIGNE — ce qu'une boutique ouvre au web, les lignes de
-- commande parties, les contingents et les précommandes, les retours clients
-- (lot S9 du plan documentation/folie-shop/plan-stock.md, § 7).
--
-- Additive : deux types et sept tables neufs. Aucune table existante n'est
-- modifiée, aucune donnée n'est lue ni réécrite, aucun droit n'est accordé. Les
-- clés étrangères restent dans le sous-contexte du stock ; une ligne de commande
-- est une référence opaque.
--
-- ⚠️ Retour arrière : tout reste en place, l'ancien code ne le lit pas. Les
-- mouvements `sale`, `customer_return` et `return_damaged` restent au registre,
-- dont l'ancien code connaît les raisons. Une boutique ouverte au web
-- n'aurait plus de stock de sécurité, et une réception ne servirait plus les
-- précommandes : fermer les deux avant de revenir en arrière.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_preorder_state" AS ENUM ('live', 'served', 'released', 'expired');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_return_verdict" AS ENUM ('restocked', 'damaged', 'lost');

-- CreateTable
CREATE TABLE "folie_shop"."stock_web_source" (
    "location_id" TEXT NOT NULL,
    "pickup" BOOLEAN NOT NULL,
    "shipping" BOOLEAN NOT NULL,
    "priority" INTEGER NOT NULL,
    "safety_stock" INTEGER NOT NULL,

    CONSTRAINT "stock_web_source_pkey" PRIMARY KEY ("location_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_order_line_sale" (
    "order_line_ref" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "sold_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_order_line_sale_pkey" PRIMARY KEY ("order_line_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_order_line_sale_item" (
    "order_line_ref" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "returned" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "stock_order_line_sale_item_pkey" PRIMARY KEY ("order_line_ref","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_preorder_quota" (
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "cap" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "stock_preorder_quota_pkey" PRIMARY KEY ("location_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_preorder" (
    "id" TEXT NOT NULL,
    "order_line_ref" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "served" INTEGER NOT NULL DEFAULT 0,
    "state" "folie_shop"."stock_preorder_state" NOT NULL DEFAULT 'live',
    "expires_at" TIMESTAMPTZ(3),
    "placed_at" TIMESTAMPTZ(3) NOT NULL,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_preorder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_customer_return" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "order_line_ref" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "received_by" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_customer_return_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_customer_return_line" (
    "return_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "verdict" "folie_shop"."stock_return_verdict" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "location_id" TEXT,
    "bin_id" TEXT,

    CONSTRAINT "stock_customer_return_line_pkey" PRIMARY KEY ("return_id","item_ref","verdict")
);

-- CreateIndex
CREATE INDEX "stock_order_line_sale_location_id_idx" ON "folie_shop"."stock_order_line_sale"("location_id");

-- CreateIndex
CREATE INDEX "stock_preorder_quota_item_ref_idx" ON "folie_shop"."stock_preorder_quota"("item_ref");

-- CreateIndex
CREATE INDEX "stock_preorder_order_line_ref_idx" ON "folie_shop"."stock_preorder"("order_line_ref");

-- CreateIndex
CREATE INDEX "stock_preorder_location_id_item_ref_state_placed_at_idx" ON "folie_shop"."stock_preorder"("location_id", "item_ref", "state", "placed_at");

-- CreateIndex
CREATE INDEX "stock_preorder_state_expires_at_idx" ON "folie_shop"."stock_preorder"("state", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_customer_return_reference_key" ON "folie_shop"."stock_customer_return"("reference");

-- CreateIndex
CREATE INDEX "stock_customer_return_order_line_ref_idx" ON "folie_shop"."stock_customer_return"("order_line_ref");

-- CreateIndex
CREATE INDEX "stock_customer_return_warehouse_id_idx" ON "folie_shop"."stock_customer_return"("warehouse_id");

-- CreateIndex
CREATE INDEX "stock_customer_return_received_at_idx" ON "folie_shop"."stock_customer_return"("received_at");

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_web_source" ADD CONSTRAINT "stock_web_source_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_order_line_sale" ADD CONSTRAINT "stock_order_line_sale_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_order_line_sale_item" ADD CONSTRAINT "stock_order_line_sale_item_order_line_ref_fkey" FOREIGN KEY ("order_line_ref") REFERENCES "folie_shop"."stock_order_line_sale"("order_line_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_preorder_quota" ADD CONSTRAINT "stock_preorder_quota_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_preorder" ADD CONSTRAINT "stock_preorder_location_id_item_ref_fkey" FOREIGN KEY ("location_id", "item_ref") REFERENCES "folie_shop"."stock_preorder_quota"("location_id", "item_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_customer_return" ADD CONSTRAINT "stock_customer_return_order_line_ref_fkey" FOREIGN KEY ("order_line_ref") REFERENCES "folie_shop"."stock_order_line_sale"("order_line_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_customer_return" ADD CONSTRAINT "stock_customer_return_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_customer_return_line" ADD CONSTRAINT "stock_customer_return_line_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "folie_shop"."stock_customer_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."stock_web_source"
  ADD CONSTRAINT "stock_web_source_numbers" CHECK ("priority" >= 1 AND "safety_stock" >= 0);

ALTER TABLE "folie_shop"."stock_order_line_sale"
  ADD CONSTRAINT "stock_order_line_sale_ref_filled" CHECK (length("order_line_ref") > 0);

-- Jamais plus de pièces rendues que vendues, même si deux retours se croisent (§ 7.3).
ALTER TABLE "folie_shop"."stock_order_line_sale_item"
  ADD CONSTRAINT "stock_order_line_sale_item_returned" CHECK (
    "quantity" > 0 AND "returned" >= 0 AND "returned" <= "quantity"
  );

-- Jamais un contingent sous ses précommandes (§ 7.2).
ALTER TABLE "folie_shop"."stock_preorder_quota"
  ADD CONSTRAINT "stock_preorder_quota_covers" CHECK ("reserved" >= 0 AND "cap" >= "reserved");

ALTER TABLE "folie_shop"."stock_preorder"
  ADD CONSTRAINT "stock_preorder_ref_filled" CHECK (length("order_line_ref") > 0),
  ADD CONSTRAINT "stock_preorder_served" CHECK (
    "quantity" > 0 AND "served" >= 0 AND "served" <= "quantity"
    AND (("state" = 'served') = ("served" = "quantity"))
  ),
  ADD CONSTRAINT "stock_preorder_ended_dated" CHECK (("state" = 'live') = ("ended_at" IS NULL));

ALTER TABLE "folie_shop"."stock_customer_return"
  ADD CONSTRAINT "stock_customer_return_reference_shape" CHECK ("reference" ~ '^RC-[0-9]{4}-[0-9]{4,}$');

-- Une pièce perdue n'est rentrée nulle part ; les autres disent où.
ALTER TABLE "folie_shop"."stock_customer_return_line"
  ADD CONSTRAINT "stock_customer_return_line_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "stock_customer_return_line_placed" CHECK (
    ("verdict" = 'lost') = ("location_id" IS NULL) AND ("location_id" IS NULL) = ("bin_id" IS NULL)
  );

-- Une ligne de commande n'a qu'une précommande en attente.
CREATE UNIQUE INDEX "stock_preorder_single_live"
  ON "folie_shop"."stock_preorder"("order_line_ref") WHERE "state" = 'live';

-- Ce qu'une ligne a vendu ne change pas ; seul le rendu augmente.
CREATE FUNCTION "folie_shop"."stock_order_line_sale_item_returns"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_order_line_sale_item ne s''efface pas : la ligne de commande est partie.';
  END IF;
  IF ROW(NEW."order_line_ref", NEW."item_ref", NEW."quantity")
     IS DISTINCT FROM ROW(OLD."order_line_ref", OLD."item_ref", OLD."quantity")
     OR NEW."returned" < OLD."returned" THEN
    RAISE EXCEPTION 'folie_shop.stock_order_line_sale_item % ne change pas : seules des pièces rendues s''y ajoutent.', OLD."order_line_ref";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_order_line_sale_item_returns"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_order_line_sale_item"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_order_line_sale_item_returns"();

-- Une précommande se termine une fois, ne change pas de demande et ne s'efface pas.
CREATE FUNCTION "folie_shop"."stock_preorder_settles_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_preorder ne s''efface pas : une précommande se sert, se relâche ou expire.';
  END IF;
  IF OLD."state" <> 'live' THEN
    RAISE EXCEPTION 'folie_shop.stock_preorder % est déjà terminée (%) : elle ne change plus.', OLD."id", OLD."state";
  END IF;
  IF ROW(NEW."id", NEW."order_line_ref", NEW."location_id", NEW."item_ref", NEW."quantity", NEW."expires_at", NEW."placed_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."order_line_ref", OLD."location_id", OLD."item_ref", OLD."quantity", OLD."expires_at", OLD."placed_at")
     OR NEW."served" < OLD."served" THEN
    RAISE EXCEPTION 'folie_shop.stock_preorder % garde ce qu''elle demande.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_preorder_settles_once"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_preorder"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_preorder_settles_once"();

CREATE TRIGGER "stock_order_line_sale_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_order_line_sale"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_customer_return_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_customer_return"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_customer_return_line_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_customer_return_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();
