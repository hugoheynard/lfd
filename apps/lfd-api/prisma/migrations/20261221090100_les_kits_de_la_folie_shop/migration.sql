-- LES KITS DE LA FOLIE SHOP — recettes, assemblages, et composants d'un kit
-- virtuel vendu (lot S10 du plan documentation/folie-shop/plan-stock.md, § 7.5).
--
-- Additive : deux types et cinq tables neufs. Aucune table existante n'est
-- modifiée, aucune donnée n'est lue ni réécrite, aucun droit n'est accordé. Les
-- clés étrangères restent dans le sous-contexte du stock.
--
-- ⚠️ Retour arrière : tout reste en place, l'ancien code ne le lit pas. Les
-- mouvements `kit_assembly` restent au registre, dont l'ancien code connaît la
-- raison. Un kit virtuel s'y lirait comme un article sans stock ; ses ventes
-- déjà saisies garderaient le SKU du kit, sans ses composants.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_kit_mode" AS ENUM ('assembled', 'virtual');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_kit_operation" AS ENUM ('assemble', 'disassemble');

-- CreateTable
CREATE TABLE "folie_shop"."stock_shop_sales_component" (
    "shop_sales_id" TEXT NOT NULL,
    "kit_ref" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "posted" INTEGER NOT NULL,
    "missing" INTEGER NOT NULL,

    CONSTRAINT "stock_shop_sales_component_pkey" PRIMARY KEY ("shop_sales_id","kit_ref","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_kit_recipe" (
    "id" TEXT NOT NULL,
    "kit_ref" TEXT NOT NULL,
    "mode" "folie_shop"."stock_kit_mode" NOT NULL,
    "status" "folie_shop"."stock_status" NOT NULL DEFAULT 'active',
    "declared_at" TIMESTAMPTZ(3) NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_kit_recipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_kit_recipe_component" (
    "recipe_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "stock_kit_recipe_component_pkey" PRIMARY KEY ("recipe_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_kit_order" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "operation" "folie_shop"."stock_kit_operation" NOT NULL,
    "recipe_id" TEXT NOT NULL,
    "kit_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "location_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "bin_code" TEXT NOT NULL,
    "performed_by" TEXT NOT NULL,
    "performed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_kit_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_kit_order_line" (
    "order_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "stock_kit_order_line_pkey" PRIMARY KEY ("order_id","item_ref")
);

-- CreateIndex
CREATE INDEX "stock_kit_recipe_kit_ref_idx" ON "folie_shop"."stock_kit_recipe"("kit_ref");

-- CreateIndex
CREATE INDEX "stock_kit_recipe_component_item_ref_idx" ON "folie_shop"."stock_kit_recipe_component"("item_ref");

-- CreateIndex
CREATE UNIQUE INDEX "stock_kit_order_reference_key" ON "folie_shop"."stock_kit_order"("reference");

-- CreateIndex
CREATE INDEX "stock_kit_order_performed_at_idx" ON "folie_shop"."stock_kit_order"("performed_at");

-- CreateIndex
CREATE INDEX "stock_kit_order_recipe_id_idx" ON "folie_shop"."stock_kit_order"("recipe_id");

-- CreateIndex
CREATE INDEX "stock_kit_order_location_id_idx" ON "folie_shop"."stock_kit_order"("location_id");

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_shop_sales_component" ADD CONSTRAINT "stock_shop_sales_component_shop_sales_id_kit_ref_fkey" FOREIGN KEY ("shop_sales_id", "kit_ref") REFERENCES "folie_shop"."stock_shop_sales_line"("shop_sales_id", "item_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_kit_recipe_component" ADD CONSTRAINT "stock_kit_recipe_component_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "folie_shop"."stock_kit_recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_kit_order" ADD CONSTRAINT "stock_kit_order_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "folie_shop"."stock_kit_recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_kit_order" ADD CONSTRAINT "stock_kit_order_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_kit_order_line" ADD CONSTRAINT "stock_kit_order_line_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "folie_shop"."stock_kit_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."stock_kit_recipe"
  ADD CONSTRAINT "stock_kit_recipe_kit_filled" CHECK (length("kit_ref") > 0),
  ADD CONSTRAINT "stock_kit_recipe_archived_dated" CHECK (
    ("status" = 'archived') = ("archived_at" IS NOT NULL)
  );

ALTER TABLE "folie_shop"."stock_kit_recipe_component"
  ADD CONSTRAINT "stock_kit_recipe_component_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_kit_recipe_component_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "folie_shop"."stock_kit_order"
  ADD CONSTRAINT "stock_kit_order_reference_shape" CHECK ("reference" ~ '^KIT-[0-9]{4}-[0-9]{4,}$'),
  ADD CONSTRAINT "stock_kit_order_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "folie_shop"."stock_kit_order_line"
  ADD CONSTRAINT "stock_kit_order_line_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "folie_shop"."stock_shop_sales_component"
  ADD CONSTRAINT "stock_shop_sales_component_not_itself" CHECK ("item_ref" <> "kit_ref"),
  ADD CONSTRAINT "stock_shop_sales_component_pieces" CHECK (
    "quantity" > 0 AND "posted" >= 0 AND "missing" >= 0 AND "posted" + "missing" = "quantity"
  );

-- Un kit n'a qu'une recette en service (§ 7.5).
CREATE UNIQUE INDEX "stock_kit_recipe_single_active"
  ON "folie_shop"."stock_kit_recipe"("kit_ref") WHERE "status" = 'active';

-- Une recette s'archive, une fois ; elle ne change pas, ne se rouvre pas et ne
-- s'efface pas (§ 7.5).
CREATE FUNCTION "folie_shop"."stock_kit_recipe_archived_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_kit_recipe ne s''efface pas : archivez la recette.';
  END IF;
  IF OLD."status" = 'archived'
     OR ROW(NEW."id", NEW."kit_ref", NEW."mode", NEW."declared_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."kit_ref", OLD."mode", OLD."declared_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_kit_recipe % est archivée, ou garde son contenu.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_kit_recipe_archived_once"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_kit_recipe"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_kit_recipe_archived_once"();

CREATE TRIGGER "stock_kit_recipe_component_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_kit_recipe_component"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_kit_order_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_kit_order"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_kit_order_line_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_kit_order_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_shop_sales_component_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_shop_sales_component"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();
