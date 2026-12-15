-- LES RÉCEPTIONS DE LA FOLIE SHOP — lot S5 du plan
-- documentation/folie-shop/plan-stock.md, § 4.5, § 4.6, § 5.6, § 6 et § 9.1.
--
-- Additive : quatre types et sept tables neufs dans le schéma `folie_shop`.
-- Aucune donnée existante n'est lue ni réécrite, aucune contrainte n'est
-- resserrée, aucun droit n'est accordé. Le stock désigne le conteneur et les
-- articles de commande par des identifiants opaques : aucune clé étrangère ne
-- traverse les sous-contextes.
--
-- Les déclencheurs tiennent ce que le domaine tient : une réception validée
-- ne change plus, elle ni ses lignes, son compté, ses lectures, ses taux et
-- sa valeur ; une lecture ne s'efface pas ; le reçu rendu aux achats s'écrit
-- une fois ; une commande dont des pièces rattachées sont reçues ne s'annule
-- pas. Un TRUNCATE de la base jetable des e2e ne les déclenche pas.
--
-- Une unicité PARTIELLE, que Prisma ne sait pas décrire : un carton de la
-- liste de colisage ne se compte qu'une fois par réception.
--
-- ⚠️ Retour arrière : les tables et les types restent en place, l'ancien code
-- ne les lit pas. Un conteneur passé `received` et les mouvements `receipt`
-- restent : l'ancien code sait lire les deux.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_receipt_status" AS ENUM ('counting', 'validated');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_scan_condition" AS ENUM ('good', 'damaged');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_scan_outcome" AS ENUM ('counted', 'unknown_code', 'ambiguous_code', 'carton_already_counted');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_scan_target" AS ENUM ('item', 'carton', 'pack');

-- CreateTable
CREATE TABLE "folie_shop"."shipment_receipt_line" (
    "shipment_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,
    "attached" BOOLEAN NOT NULL,

    CONSTRAINT "shipment_receipt_line_pkey" PRIMARY KEY ("shipment_id","order_item_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_receipt" (
    "id" TEXT NOT NULL,
    "shipment_id" TEXT NOT NULL,
    "shipment_reference" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "status" "folie_shop"."stock_receipt_status" NOT NULL DEFAULT 'counting',
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "validated_at" TIMESTAMPTZ(3),
    "unallocated_millicents" BIGINT,

    CONSTRAINT "stock_receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_receipt_line" (
    "id" TEXT NOT NULL,
    "receipt_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "order_reference" TEXT NOT NULL,
    "supplier_name" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "expected" INTEGER NOT NULL,
    "attached" BOOLEAN NOT NULL,
    "carton_pieces" INTEGER NOT NULL,
    "good" INTEGER,
    "damaged" INTEGER,

    CONSTRAINT "stock_receipt_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_receipt_count" (
    "receipt_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "good" INTEGER NOT NULL,
    "damaged" INTEGER NOT NULL,
    "off_order" BOOLEAN NOT NULL,

    CONSTRAINT "stock_receipt_count_pkey" PRIMARY KEY ("receipt_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_receipt_scan" (
    "receipt_id" TEXT NOT NULL,
    "scan_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "condition" "folie_shop"."stock_scan_condition" NOT NULL,
    "outcome" "folie_shop"."stock_scan_outcome" NOT NULL,
    "target_kind" "folie_shop"."stock_scan_target",
    "target_id" TEXT,
    "scanned_at" TIMESTAMPTZ(3) NOT NULL,
    "dismissed_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_receipt_scan_pkey" PRIMARY KEY ("receipt_id","scan_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_receipt_rate" (
    "receipt_id" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "per_euro_micros" BIGINT NOT NULL,
    "rated_on" DATE NOT NULL,
    "source" TEXT NOT NULL,

    CONSTRAINT "stock_receipt_rate_pkey" PRIMARY KEY ("receipt_id","currency_code")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_receipt_line_value" (
    "line_id" TEXT NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "goods_millicents" BIGINT NOT NULL,
    "landed_millicents" BIGINT NOT NULL,

    CONSTRAINT "stock_receipt_line_value_pkey" PRIMARY KEY ("line_id")
);

-- CreateIndex
CREATE INDEX "shipment_receipt_line_order_item_id_idx" ON "folie_shop"."shipment_receipt_line"("order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_receipt_shipment_id_key" ON "folie_shop"."stock_receipt"("shipment_id");

-- CreateIndex
CREATE INDEX "stock_receipt_status_opened_at_idx" ON "folie_shop"."stock_receipt"("status", "opened_at");

-- CreateIndex
CREATE INDEX "stock_receipt_line_order_item_id_idx" ON "folie_shop"."stock_receipt_line"("order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_receipt_line_receipt_id_order_item_id_key" ON "folie_shop"."stock_receipt_line"("receipt_id", "order_item_id");

-- AddForeignKey
ALTER TABLE "folie_shop"."shipment_receipt_line" ADD CONSTRAINT "shipment_receipt_line_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "folie_shop"."shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."shipment_receipt_line" ADD CONSTRAINT "shipment_receipt_line_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "folie_shop"."purchase_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_receipt_line" ADD CONSTRAINT "stock_receipt_line_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "folie_shop"."stock_receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_receipt_count" ADD CONSTRAINT "stock_receipt_count_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "folie_shop"."stock_receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_receipt_scan" ADD CONSTRAINT "stock_receipt_scan_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "folie_shop"."stock_receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_receipt_rate" ADD CONSTRAINT "stock_receipt_rate_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "folie_shop"."stock_receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_receipt_line_value" ADD CONSTRAINT "stock_receipt_line_value_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "folie_shop"."stock_receipt_line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."shipment_receipt_line"
  ADD CONSTRAINT "shipment_receipt_line_pieces_positive" CHECK ("pieces" > 0);

ALTER TABLE "folie_shop"."stock_receipt"
  ADD CONSTRAINT "stock_receipt_validated_complete" CHECK (
    ("status" = 'counting' AND "validated_at" IS NULL AND "unallocated_millicents" IS NULL)
    OR ("status" = 'validated' AND "validated_at" IS NOT NULL AND "unallocated_millicents" >= 0)
  );

ALTER TABLE "folie_shop"."stock_receipt_line"
  ADD CONSTRAINT "stock_receipt_line_position_positive" CHECK ("position" > 0),
  ADD CONSTRAINT "stock_receipt_line_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_receipt_line_currency_shape" CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "stock_receipt_line_expected_by_origin" CHECK (
    ("attached" AND "expected" = 0) OR (NOT "attached" AND "expected" > 0)
  ),
  ADD CONSTRAINT "stock_receipt_line_carton_pieces_not_negative" CHECK ("carton_pieces" >= 0),
  ADD CONSTRAINT "stock_receipt_line_counted_together" CHECK (
    ("good" IS NULL AND "damaged" IS NULL) OR ("good" >= 0 AND "damaged" >= 0)
  );

ALTER TABLE "folie_shop"."stock_receipt_count"
  ADD CONSTRAINT "stock_receipt_count_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_receipt_count_not_negative" CHECK ("good" >= 0 AND "damaged" >= 0);

ALTER TABLE "folie_shop"."stock_receipt_scan"
  ADD CONSTRAINT "stock_receipt_scan_id_filled" CHECK (length("scan_id") BETWEEN 1 AND 64),
  ADD CONSTRAINT "stock_receipt_scan_target_by_outcome" CHECK (
    ("outcome" IN ('counted', 'carton_already_counted') AND "target_kind" IS NOT NULL AND "target_id" IS NOT NULL)
    OR ("outcome" IN ('unknown_code', 'ambiguous_code') AND "target_kind" IS NULL AND "target_id" IS NULL)
  );

-- Un carton de la liste de colisage ne se compte qu'une fois (§ 4.4 bis).
CREATE UNIQUE INDEX "stock_receipt_scan_carton_once" ON "folie_shop"."stock_receipt_scan"("receipt_id", "target_id")
  WHERE "target_kind" = 'carton' AND "outcome" = 'counted';

ALTER TABLE "folie_shop"."stock_receipt_rate"
  ADD CONSTRAINT "stock_receipt_rate_currency_shape" CHECK ("currency_code" ~ '^[A-Z]{3}$' AND "currency_code" <> 'EUR'),
  ADD CONSTRAINT "stock_receipt_rate_positive" CHECK ("per_euro_micros" > 0),
  ADD CONSTRAINT "stock_receipt_rate_source_filled" CHECK (length("source") BETWEEN 1 AND 120);

ALTER TABLE "folie_shop"."stock_receipt_line_value"
  ADD CONSTRAINT "stock_receipt_line_value_not_negative" CHECK (
    "unit_price_minor" >= 0 AND "goods_millicents" >= 0 AND "landed_millicents" >= 0
  );

-- Une réception validée ne change plus (§ 5.6) : une erreur de comptage se
-- corrige par un inventaire.
CREATE FUNCTION "folie_shop"."stock_receipt_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_receipt ne se supprime pas.';
  END IF;
  IF OLD."status" = 'validated' THEN
    RAISE EXCEPTION 'folie_shop.stock_receipt % est validée : elle ne change plus.', OLD."id";
  END IF;
  IF ROW(NEW."id", NEW."shipment_id", NEW."warehouse_id", NEW."opened_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."shipment_id", OLD."warehouse_id", OLD."opened_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_receipt % garde son conteneur et son entrepôt.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_receipt_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_receipt"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_kept"();

-- Ce qu'une réception porte se fige avec elle.
CREATE FUNCTION "folie_shop"."stock_receipt_part_open"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  receipt_status "folie_shop"."stock_receipt_status";
BEGIN
  SELECT "status" INTO receipt_status FROM "folie_shop"."stock_receipt"
   WHERE "id" = COALESCE(NEW."receipt_id", OLD."receipt_id");
  IF receipt_status = 'validated' THEN
    RAISE EXCEPTION 'folie_shop.% : la réception est validée, son contenu est figé.', TG_TABLE_NAME;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "stock_receipt_line_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_receipt_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_part_open"();

CREATE TRIGGER "stock_receipt_count_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_receipt_count"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_part_open"();

CREATE TRIGGER "stock_receipt_scan_open"
  BEFORE INSERT OR UPDATE ON "folie_shop"."stock_receipt_scan"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_part_open"();

CREATE TRIGGER "stock_receipt_rate_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_receipt_rate"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_part_open"();

-- Une ligne annoncée reste ; seule une ligne rattachée se retire, quand
-- l'équipe change d'avis (§ 5.6).
CREATE FUNCTION "folie_shop"."stock_receipt_line_announced_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT OLD."attached" THEN
    RAISE EXCEPTION 'folie_shop.stock_receipt_line : une ligne annoncée par le conteneur ne se retire pas.';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER "stock_receipt_line_announced_kept"
  BEFORE DELETE ON "folie_shop"."stock_receipt_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_line_announced_kept"();

-- Une lecture s'écrit une fois ; celle qu'on a mise de côté s'écarte, une fois (§ 6).
CREATE FUNCTION "folie_shop"."stock_receipt_scan_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."dismissed_at" IS NULL AND NEW."dismissed_at" IS NOT NULL
       AND OLD."outcome" IN ('unknown_code', 'ambiguous_code')
       AND ROW(NEW."receipt_id", NEW."scan_id", NEW."code", NEW."condition", NEW."outcome", NEW."scanned_at")
       IS NOT DISTINCT FROM
       ROW(OLD."receipt_id", OLD."scan_id", OLD."code", OLD."condition", OLD."outcome", OLD."scanned_at") THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'folie_shop.stock_receipt_scan ne change pas : corrigez le compté à la main.';
END;
$$;

CREATE TRIGGER "stock_receipt_scan_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_receipt_scan"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_scan_kept"();

-- La valeur d'une ligne s'écrit une fois, avec la validation (§ 9.1).
CREATE FUNCTION "folie_shop"."stock_receipt_line_value_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1
        FROM "folie_shop"."stock_receipt_line" l
        JOIN "folie_shop"."stock_receipt" r ON r."id" = l."receipt_id"
       WHERE l."id" = NEW."line_id" AND r."status" = 'validated'
    ) THEN
      RAISE EXCEPTION 'folie_shop.stock_receipt_line_value : la réception est validée, sa valeur est figée.';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'folie_shop.stock_receipt_line_value ne change pas : une valeur entrée se revalorise par un mouvement.';
END;
$$;

CREATE TRIGGER "stock_receipt_line_value_once"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_receipt_line_value"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_receipt_line_value_once"();

-- Le reçu rendu aux achats ne se réécrit pas (§ 5.6).
CREATE FUNCTION "folie_shop"."shipment_receipt_line_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.shipment_receipt_line ne change pas : le conteneur est reçu.';
END;
$$;

CREATE TRIGGER "shipment_receipt_line_frozen"
  BEFORE UPDATE OR DELETE ON "folie_shop"."shipment_receipt_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."shipment_receipt_line_frozen"();

-- Une commande dont des pièces rattachées sont reçues ne s'annule pas : aucun
-- conteneur ne les annonçait, et le déclencheur des conteneurs ne les voit pas.
CREATE FUNCTION "folie_shop"."purchase_order_cancel_unreceived"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM "folie_shop"."shipment_receipt_line" rl
      JOIN "folie_shop"."purchase_order_item" i ON i."id" = rl."order_item_id"
      JOIN "folie_shop"."purchase_order_line" l ON l."id" = i."line_id"
     WHERE l."order_id" = NEW."id"
  ) THEN
    RAISE EXCEPTION 'folie_shop.purchase_order % ne s''annule plus : des pièces en sont reçues.', NEW."reference";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_order_cancel_unreceived"
  BEFORE UPDATE ON "folie_shop"."purchase_order"
  FOR EACH ROW WHEN (NEW."status" = 'cancelled' AND OLD."status" IS DISTINCT FROM 'cancelled')
  EXECUTE FUNCTION "folie_shop"."purchase_order_cancel_unreceived"();
