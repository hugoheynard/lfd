-- LES CONTENEURS DE LA FOLIE SHOP — lot S4 du plan
-- documentation/folie-shop/plan-stock.md, § 4.3, § 4.4, § 4.4 bis et § 4.5.
--
-- Additive : trois types et huit tables neufs dans le schéma `folie_shop`.
-- Aucune donnée existante n'est lue ni réécrite, aucune contrainte n'est
-- resserrée. L'entrepôt de destination est un identifiant opaque du stock :
-- aucune clé étrangère ne traverse les sous-contextes.
--
-- Deux règles du lot S3 s'ouvrent, à un seul geste : réduire la quantité
-- d'une ligne d'une commande PASSÉE, jamais sous ce qui est en conteneur.
--   · la fonction `purchase_order_item_draft_only` est remplacée ; tout autre
--     changement d'une commande sortie du brouillon reste refusé ;
--   · le CHECK `purchase_order_item_pieces_positive` devient « jamais
--     négatif » (zéro : le fournisseur ne livrera rien de ce SKU), et la
--     fonction refuse zéro partout ailleurs que dans ce geste.
--
-- Les déclencheurs tiennent aussi : un conteneur n'emporte jamais plus que le
-- reste à expédier, son contenu se fige à l'arrivée, une commande emportée ne
-- s'annule pas, un frais écrit ne se réécrit pas, une liste confirmée non
-- plus. Un TRUNCATE de la base jetable des e2e ne les déclenche pas.
--
-- Une unicité PARTIELLE, que Prisma ne sait pas décrire : la liste de
-- colisage en vigueur d'un fournisseur dans un conteneur.
--
-- ⚠️ Retour arrière : les tables et les types restent en place, l'ancien code
-- ne les lit pas. Les pièces réduites restent réduites ; l'ancien code lit
-- une ligne à zéro pièce comme une autre.

-- CreateEnum
CREATE TYPE "folie_shop"."shipment_status" AS ENUM ('planned', 'in_transit', 'arrived', 'received', 'cancelled', 'lost');

-- CreateEnum
CREATE TYPE "folie_shop"."landed_cost_kind" AS ENUM ('freight', 'customs_duty', 'forwarding', 'insurance', 'other');

-- CreateEnum
CREATE TYPE "folie_shop"."landed_cost_allocation" AS ENUM ('value', 'pieces');

-- CreateTable
CREATE TABLE "folie_shop"."shipment" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "carrier" TEXT,
    "destination_location_id" TEXT NOT NULL,
    "status" "folie_shop"."shipment_status" NOT NULL DEFAULT 'planned',
    "departed_on" DATE,
    "expected_arrival_on" DATE,
    "arrived_on" DATE,
    "planned_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."shipment_line" (
    "shipment_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,

    CONSTRAINT "shipment_line_pkey" PRIMARY KEY ("shipment_id","order_item_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."shipment_lateness_notice" (
    "shipment_id" TEXT NOT NULL,
    "expected_arrival_on" DATE NOT NULL,
    "noticed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shipment_lateness_notice_pkey" PRIMARY KEY ("shipment_id","expected_arrival_on")
);

-- CreateTable
CREATE TABLE "folie_shop"."landed_cost" (
    "id" TEXT NOT NULL,
    "shipment_id" TEXT NOT NULL,
    "kind" "folie_shop"."landed_cost_kind" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "invoice_reference" TEXT,
    "allocation" "folie_shop"."landed_cost_allocation" NOT NULL DEFAULT 'value',
    "added_at" TIMESTAMPTZ(3) NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "landed_cost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."packing_list" (
    "id" TEXT NOT NULL,
    "shipment_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "imported_at" TIMESTAMPTZ(3) NOT NULL,
    "replaced_at" TIMESTAMPTZ(3),

    CONSTRAINT "packing_list_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."packing_carton" (
    "id" TEXT NOT NULL,
    "packing_list_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "number" TEXT NOT NULL,

    CONSTRAINT "packing_carton_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."packing_carton_line" (
    "carton_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,

    CONSTRAINT "packing_carton_line_pkey" PRIMARY KEY ("carton_id","order_item_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."packing_list_layout" (
    "supplier_id" TEXT NOT NULL,
    "carton_column" TEXT NOT NULL,
    "pieces_column" TEXT NOT NULL,
    "code_column" TEXT,
    "supplier_reference_column" TEXT,
    "size_column" TEXT,
    "colour_column" TEXT,

    CONSTRAINT "packing_list_layout_pkey" PRIMARY KEY ("supplier_id")
);

-- CreateIndex
CREATE INDEX "shipment_status_expected_arrival_on_idx" ON "folie_shop"."shipment"("status", "expected_arrival_on");

-- CreateIndex
CREATE INDEX "shipment_line_order_item_id_idx" ON "folie_shop"."shipment_line"("order_item_id");

-- CreateIndex
CREATE INDEX "landed_cost_shipment_id_idx" ON "folie_shop"."landed_cost"("shipment_id");

-- CreateIndex
CREATE INDEX "packing_list_shipment_id_supplier_id_idx" ON "folie_shop"."packing_list"("shipment_id", "supplier_id");

-- CreateIndex
CREATE INDEX "packing_list_supplier_id_idx" ON "folie_shop"."packing_list"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "packing_carton_packing_list_id_number_key" ON "folie_shop"."packing_carton"("packing_list_id", "number");

-- CreateIndex
CREATE INDEX "packing_carton_line_order_item_id_idx" ON "folie_shop"."packing_carton_line"("order_item_id");

-- AddForeignKey
ALTER TABLE "folie_shop"."shipment_line" ADD CONSTRAINT "shipment_line_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "folie_shop"."shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."shipment_line" ADD CONSTRAINT "shipment_line_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "folie_shop"."purchase_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."shipment_lateness_notice" ADD CONSTRAINT "shipment_lateness_notice_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "folie_shop"."shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."landed_cost" ADD CONSTRAINT "landed_cost_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "folie_shop"."shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."packing_list" ADD CONSTRAINT "packing_list_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "folie_shop"."shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."packing_list" ADD CONSTRAINT "packing_list_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."packing_carton" ADD CONSTRAINT "packing_carton_packing_list_id_fkey" FOREIGN KEY ("packing_list_id") REFERENCES "folie_shop"."packing_list"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."packing_carton_line" ADD CONSTRAINT "packing_carton_line_carton_id_fkey" FOREIGN KEY ("carton_id") REFERENCES "folie_shop"."packing_carton"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."packing_carton_line" ADD CONSTRAINT "packing_carton_line_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "folie_shop"."purchase_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."packing_list_layout" ADD CONSTRAINT "packing_list_layout_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."shipment"
  ADD CONSTRAINT "shipment_reference_filled" CHECK ("reference" = btrim("reference") AND length("reference") BETWEEN 1 AND 64),
  ADD CONSTRAINT "shipment_carrier_filled" CHECK ("carrier" IS NULL OR length("carrier") BETWEEN 1 AND 64),
  ADD CONSTRAINT "shipment_dates_by_status" CHECK (
    ("status" IN ('planned', 'cancelled') AND "departed_on" IS NULL AND "arrived_on" IS NULL)
    OR ("status" IN ('in_transit', 'lost') AND "departed_on" IS NOT NULL AND "arrived_on" IS NULL)
    OR ("status" IN ('arrived', 'received') AND "departed_on" IS NOT NULL AND "arrived_on" IS NOT NULL)
  ),
  ADD CONSTRAINT "shipment_arrival_after_departure" CHECK ("arrived_on" IS NULL OR "arrived_on" >= "departed_on");

ALTER TABLE "folie_shop"."shipment_line"
  ADD CONSTRAINT "shipment_line_pieces_positive" CHECK ("pieces" > 0);

ALTER TABLE "folie_shop"."landed_cost"
  ADD CONSTRAINT "landed_cost_amount_positive" CHECK ("amount_cents" > 0),
  ADD CONSTRAINT "landed_cost_invoice_reference_filled" CHECK ("invoice_reference" IS NULL OR length("invoice_reference") BETWEEN 1 AND 64);

-- Une seule liste en vigueur par conteneur et par fournisseur (§ 4.4 bis).
CREATE UNIQUE INDEX "packing_list_current" ON "folie_shop"."packing_list"("shipment_id", "supplier_id") WHERE "replaced_at" IS NULL;

ALTER TABLE "folie_shop"."packing_carton"
  ADD CONSTRAINT "packing_carton_position_positive" CHECK ("position" > 0),
  ADD CONSTRAINT "packing_carton_number_filled" CHECK (length("number") BETWEEN 1 AND 64);

ALTER TABLE "folie_shop"."packing_carton_line"
  ADD CONSTRAINT "packing_carton_line_pieces_positive" CHECK ("pieces" > 0);

ALTER TABLE "folie_shop"."packing_list_layout"
  ADD CONSTRAINT "packing_list_layout_article_named" CHECK ("code_column" IS NOT NULL OR "supplier_reference_column" IS NOT NULL);

-- Réduire une ligne d'une commande passée, et rien d'autre (§ 4.3).
ALTER TABLE "folie_shop"."purchase_order_item" DROP CONSTRAINT "purchase_order_item_pieces_positive";
ALTER TABLE "folie_shop"."purchase_order_item"
  ADD CONSTRAINT "purchase_order_item_pieces_not_negative" CHECK ("pieces" >= 0);

CREATE OR REPLACE FUNCTION "folie_shop"."purchase_order_item_draft_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  order_status "folie_shop"."purchase_order_status";
  shipped INTEGER;
BEGIN
  SELECT o."status" INTO order_status
    FROM "folie_shop"."purchase_order_line" l
    JOIN "folie_shop"."purchase_order" o ON o."id" = l."order_id"
   WHERE l."id" = COALESCE(NEW."line_id", OLD."line_id");
  IF order_status = 'placed' AND TG_OP = 'UPDATE' THEN
    IF ROW(NEW."id", NEW."line_id", NEW."item_ref") IS NOT DISTINCT FROM ROW(OLD."id", OLD."line_id", OLD."item_ref")
       AND NEW."pieces" < OLD."pieces" THEN
      SELECT COALESCE(SUM(sl."pieces"), 0) INTO shipped
        FROM "folie_shop"."shipment_line" sl
        JOIN "folie_shop"."shipment" s ON s."id" = sl."shipment_id"
       WHERE sl."order_item_id" = NEW."id" AND s."status" NOT IN ('cancelled', 'lost');
      IF NEW."pieces" < shipped THEN
        RAISE EXCEPTION 'folie_shop.purchase_order_item : % pièces sont déjà en conteneur, la ligne ne descend pas à %.', shipped, NEW."pieces";
      END IF;
      RETURN NEW;
    END IF;
  END IF;
  IF order_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'folie_shop.purchase_order_item : la commande n''est plus un brouillon, ses pièces sont figées.';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF NEW."pieces" = 0 THEN
      RAISE EXCEPTION 'folie_shop.purchase_order_item : une ligne se commande pour au moins une pièce.';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Une commande dont un conteneur emporte une ligne ne s'annule pas (§ 4.3).
CREATE FUNCTION "folie_shop"."purchase_order_cancel_unshipped"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM "folie_shop"."shipment_line" sl
      JOIN "folie_shop"."shipment" s ON s."id" = sl."shipment_id"
      JOIN "folie_shop"."purchase_order_item" i ON i."id" = sl."order_item_id"
      JOIN "folie_shop"."purchase_order_line" l ON l."id" = i."line_id"
     WHERE l."order_id" = NEW."id" AND s."status" NOT IN ('cancelled', 'lost')
  ) THEN
    RAISE EXCEPTION 'folie_shop.purchase_order % ne s''annule plus : un conteneur en emporte des pièces.', NEW."reference";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_order_cancel_unshipped"
  BEFORE UPDATE ON "folie_shop"."purchase_order"
  FOR EACH ROW WHEN (NEW."status" = 'cancelled' AND OLD."status" IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION "folie_shop"."purchase_order_cancel_unshipped"();

-- Le contenu d'un conteneur : en chemin seulement, et jamais plus que ce qui
-- reste à expédier d'une commande en cours (§ 4.3, § 4.4).
CREATE FUNCTION "folie_shop"."shipment_line_guarded"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  carrier_status "folie_shop"."shipment_status";
  order_status "folie_shop"."purchase_order_status";
  ordered INTEGER;
  elsewhere INTEGER;
BEGIN
  SELECT "status" INTO carrier_status FROM "folie_shop"."shipment"
   WHERE "id" = COALESCE(NEW."shipment_id", OLD."shipment_id");
  IF carrier_status NOT IN ('planned', 'in_transit') THEN
    RAISE EXCEPTION 'folie_shop.shipment_line : le conteneur n''est plus en chemin (%), son contenu est figé.', carrier_status;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW."shipment_id", NEW."order_item_id") IS DISTINCT FROM ROW(OLD."shipment_id", OLD."order_item_id") THEN
      RAISE EXCEPTION 'folie_shop.shipment_line garde son conteneur et son article.';
    END IF;
    IF NEW."pieces" <= OLD."pieces" THEN
      RETURN NEW;
    END IF;
  END IF;
  SELECT o."status", i."pieces" INTO order_status, ordered
    FROM "folie_shop"."purchase_order_item" i
    JOIN "folie_shop"."purchase_order_line" l ON l."id" = i."line_id"
    JOIN "folie_shop"."purchase_order" o ON o."id" = l."order_id"
   WHERE i."id" = NEW."order_item_id";
  SELECT COALESCE(SUM(sl."pieces"), 0) INTO elsewhere
    FROM "folie_shop"."shipment_line" sl
    JOIN "folie_shop"."shipment" s ON s."id" = sl."shipment_id"
   WHERE sl."order_item_id" = NEW."order_item_id"
     AND sl."shipment_id" <> NEW."shipment_id"
     AND s."status" NOT IN ('cancelled', 'lost');
  IF order_status IS DISTINCT FROM 'placed' THEN
    RAISE EXCEPTION 'folie_shop.shipment_line : la commande n''est pas en cours (%), elle ne part pas en conteneur.', order_status;
  END IF;
  IF NEW."pieces" + elsewhere > ordered THEN
    RAISE EXCEPTION 'folie_shop.shipment_line : % pièces dépassent le reste à expédier (%).', NEW."pieces", ordered - elsewhere;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "shipment_line_guarded"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."shipment_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."shipment_line_guarded"();

-- Un conteneur ne se supprime pas, et ne change plus une fois terminé (§ 4.4).
CREATE FUNCTION "folie_shop"."shipment_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.shipment ne se supprime pas : annulez-le.';
  END IF;
  IF OLD."status" IN ('received', 'cancelled', 'lost') THEN
    RAISE EXCEPTION 'folie_shop.shipment % est terminé (%) : il ne change plus.', OLD."reference", OLD."status";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "shipment_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."shipment"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."shipment_kept"();

-- Un frais écrit garde son montant ; il se retire une fois (§ 4.5).
CREATE FUNCTION "folie_shop"."landed_cost_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."withdrawn_at" IS NULL AND NEW."withdrawn_at" IS NOT NULL
       AND ROW(NEW."id", NEW."shipment_id", NEW."kind", NEW."amount_cents", NEW."invoice_reference", NEW."allocation", NEW."added_at")
       IS NOT DISTINCT FROM
       ROW(OLD."id", OLD."shipment_id", OLD."kind", OLD."amount_cents", OLD."invoice_reference", OLD."allocation", OLD."added_at") THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'folie_shop.landed_cost ne change pas : retirez le frais et saisissez le bon.';
END;
$$;

CREATE TRIGGER "landed_cost_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."landed_cost"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."landed_cost_kept"();

-- Une liste confirmée et ses cartons ne changent plus ; elle se remplace (§ 4.4 bis).
CREATE FUNCTION "folie_shop"."packing_list_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."replaced_at" IS NULL AND NEW."replaced_at" IS NOT NULL
       AND ROW(NEW."id", NEW."shipment_id", NEW."supplier_id", NEW."file_name", NEW."storage_key", NEW."imported_at")
       IS NOT DISTINCT FROM
       ROW(OLD."id", OLD."shipment_id", OLD."supplier_id", OLD."file_name", OLD."storage_key", OLD."imported_at") THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'folie_shop.packing_list ne change pas : importez une autre liste.';
END;
$$;

CREATE TRIGGER "packing_list_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."packing_list"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."packing_list_kept"();

CREATE FUNCTION "folie_shop"."packing_carton_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.% ne change pas : importez une autre liste de colisage.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "packing_carton_frozen"
  BEFORE UPDATE OR DELETE ON "folie_shop"."packing_carton"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."packing_carton_frozen"();

CREATE TRIGGER "packing_carton_line_frozen"
  BEFORE UPDATE OR DELETE ON "folie_shop"."packing_carton_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."packing_carton_frozen"();
