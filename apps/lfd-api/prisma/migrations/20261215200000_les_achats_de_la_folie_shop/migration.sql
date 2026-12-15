-- LES ACHATS DE LA FOLIE SHOP — lot S3 du plan
-- documentation/folie-shop/plan-stock.md, § 4.1–4.3 et § 4.6.
--
-- Additive : deux types et sept tables neufs dans le schéma `folie_shop`.
-- Rien d'existant n'est lu, modifié ni resserré. Aucune clé étrangère ne
-- vise une table du stock ni du catalogue : l'entrepôt de destination et le
-- SKU sont des identifiants opaques, relus par les lectures que ces
-- sous-contextes publient.
--
-- Les CHECK font refuser à la base ce que le domaine refuse. Trois
-- déclencheurs tiennent ce qui ne change plus : le contenu d'un carton (un
-- autre contenu est un autre carton, § 4.2), les lignes d'une commande sortie
-- du brouillon (§ 4.3), et l'identité d'une commande (référence, fournisseur,
-- devise) comme son état une fois annulée ou soldée. Un TRUNCATE de la base
-- jetable des e2e ne les déclenche pas.
--
-- Une unicité PARTIELLE, que Prisma ne sait pas décrire : le nom d'un
-- fournisseur en service, sans égard à la casse.
--
-- ⚠️ Retour arrière : les tables et les types restent en place ; l'ancien
-- code ne les lit pas.

-- CreateEnum
CREATE TYPE "folie_shop"."purchasing_status" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "folie_shop"."purchase_order_status" AS ENUM ('draft', 'placed', 'cancelled', 'closed');

-- CreateTable
CREATE TABLE "folie_shop"."supplier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "contact" TEXT,
    "currency_code" TEXT NOT NULL,
    "manufacturing_lead_days" INTEGER NOT NULL,
    "transit_lead_days" INTEGER NOT NULL,
    "status" "folie_shop"."purchasing_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_pack" (
    "id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "barcode" TEXT,
    "status" "folie_shop"."purchasing_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "supplier_pack_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_pack_line" (
    "pack_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,

    CONSTRAINT "supplier_pack_line_pkey" PRIMARY KEY ("pack_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."purchase_order_counter" (
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "purchase_order_counter_pkey" PRIMARY KEY ("year")
);

-- CreateTable
CREATE TABLE "folie_shop"."purchase_order" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "supplier_reference" TEXT,
    "currency_code" TEXT NOT NULL,
    "destination_location_id" TEXT NOT NULL,
    "estimated_arrival_on" DATE NOT NULL,
    "status" "folie_shop"."purchase_order_status" NOT NULL DEFAULT 'draft',
    "drafted_at" TIMESTAMPTZ(3) NOT NULL,
    "placed_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."purchase_order_line" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "pack_id" TEXT,
    "pack_count" INTEGER,
    "unit_price_minor" INTEGER,

    CONSTRAINT "purchase_order_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."purchase_order_item" (
    "id" TEXT NOT NULL,
    "line_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,

    CONSTRAINT "purchase_order_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "supplier_pack_supplier_id_status_idx" ON "folie_shop"."supplier_pack"("supplier_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_reference_key" ON "folie_shop"."purchase_order"("reference");

-- CreateIndex
CREATE INDEX "purchase_order_supplier_id_status_idx" ON "folie_shop"."purchase_order"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "purchase_order_status_idx" ON "folie_shop"."purchase_order"("status");

-- CreateIndex
CREATE INDEX "purchase_order_line_pack_id_idx" ON "folie_shop"."purchase_order_line"("pack_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_line_order_id_position_key" ON "folie_shop"."purchase_order_line"("order_id", "position");

-- CreateIndex
CREATE INDEX "purchase_order_item_item_ref_idx" ON "folie_shop"."purchase_order_item"("item_ref");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_item_line_id_item_ref_key" ON "folie_shop"."purchase_order_item"("line_id", "item_ref");

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_pack" ADD CONSTRAINT "supplier_pack_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_pack_line" ADD CONSTRAINT "supplier_pack_line_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "folie_shop"."supplier_pack"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."purchase_order" ADD CONSTRAINT "purchase_order_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."purchase_order_line" ADD CONSTRAINT "purchase_order_line_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "folie_shop"."purchase_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."purchase_order_line" ADD CONSTRAINT "purchase_order_line_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "folie_shop"."supplier_pack"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."purchase_order_item" ADD CONSTRAINT "purchase_order_item_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "folie_shop"."purchase_order_line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."supplier"
  ADD CONSTRAINT "supplier_name_filled" CHECK ("name" = btrim("name") AND length("name") BETWEEN 1 AND 120),
  ADD CONSTRAINT "supplier_country_shape" CHECK ("country_code" ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT "supplier_currency_shape" CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "supplier_lead_days_bounded" CHECK ("manufacturing_lead_days" BETWEEN 0 AND 365 AND "transit_lead_days" BETWEEN 0 AND 365);

-- Un nom par fournisseur en service, sans égard à la casse (§ 4.1).
CREATE UNIQUE INDEX "supplier_active_name" ON "folie_shop"."supplier"(lower("name")) WHERE "status" = 'active';

ALTER TABLE "folie_shop"."supplier_pack"
  ADD CONSTRAINT "supplier_pack_reference_filled" CHECK (length("reference") BETWEEN 1 AND 64),
  ADD CONSTRAINT "supplier_pack_barcode_filled" CHECK ("barcode" IS NULL OR length("barcode") BETWEEN 1 AND 64);

ALTER TABLE "folie_shop"."supplier_pack_line"
  ADD CONSTRAINT "supplier_pack_line_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "supplier_pack_line_pieces_positive" CHECK ("pieces" > 0);

ALTER TABLE "folie_shop"."purchase_order_counter"
  ADD CONSTRAINT "purchase_order_counter_last_positive" CHECK ("last" > 0);

ALTER TABLE "folie_shop"."purchase_order"
  ADD CONSTRAINT "purchase_order_reference_shape" CHECK ("reference" ~ '^PO-[0-9]{4}-[0-9]{4,}$'),
  ADD CONSTRAINT "purchase_order_currency_shape" CHECK ("currency_code" ~ '^[A-Z]{3}$'),
  -- Un brouillon n'est pas passé ; une commande passée ou soldée l'a été ;
  -- une annulée peut l'avoir été, ou non.
  ADD CONSTRAINT "purchase_order_placed_at_by_status" CHECK (
    ("status" = 'draft' AND "placed_at" IS NULL)
    OR ("status" IN ('placed', 'closed') AND "placed_at" IS NOT NULL)
    OR "status" = 'cancelled'
  );

ALTER TABLE "folie_shop"."purchase_order_line"
  ADD CONSTRAINT "purchase_order_line_position_positive" CHECK ("position" > 0),
  ADD CONSTRAINT "purchase_order_line_pack_complete" CHECK (("pack_id" IS NULL) = ("pack_count" IS NULL)),
  ADD CONSTRAINT "purchase_order_line_pack_count_positive" CHECK ("pack_count" IS NULL OR "pack_count" > 0),
  ADD CONSTRAINT "purchase_order_line_price_not_negative" CHECK ("unit_price_minor" IS NULL OR "unit_price_minor" >= 0);

ALTER TABLE "folie_shop"."purchase_order_item"
  ADD CONSTRAINT "purchase_order_item_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "purchase_order_item_pieces_positive" CHECK ("pieces" > 0);

-- Le contenu d'un carton ne change jamais (§ 4.2) : la réception d'une
-- commande passée lirait sinon un contenu qui n'était pas celui commandé.
CREATE FUNCTION "folie_shop"."supplier_pack_line_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.supplier_pack_line ne change pas : archivez le carton et déclarez-en un autre.';
END;
$$;

CREATE TRIGGER "supplier_pack_line_frozen"
  BEFORE UPDATE OR DELETE ON "folie_shop"."supplier_pack_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_pack_line_frozen"();

-- Les lignes d'une commande ne bougent qu'en brouillon (§ 4.3).
CREATE FUNCTION "folie_shop"."purchase_order_line_draft_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  order_status "folie_shop"."purchase_order_status";
BEGIN
  SELECT "status" INTO order_status FROM "folie_shop"."purchase_order"
   WHERE "id" = COALESCE(NEW."order_id", OLD."order_id");
  IF order_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'folie_shop.purchase_order_line : la commande % n''est plus un brouillon, ses lignes sont figées.', COALESCE(NEW."order_id", OLD."order_id");
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "purchase_order_line_draft_only"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."purchase_order_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."purchase_order_line_draft_only"();

CREATE FUNCTION "folie_shop"."purchase_order_item_draft_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  order_status "folie_shop"."purchase_order_status";
BEGIN
  SELECT o."status" INTO order_status
    FROM "folie_shop"."purchase_order_line" l
    JOIN "folie_shop"."purchase_order" o ON o."id" = l."order_id"
   WHERE l."id" = COALESCE(NEW."line_id", OLD."line_id");
  IF order_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'folie_shop.purchase_order_item : la commande n''est plus un brouillon, ses pièces sont figées.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "purchase_order_item_draft_only"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."purchase_order_item"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."purchase_order_item_draft_only"();

-- Une commande garde son identité, ne se supprime pas, et ne bouge plus une
-- fois annulée ou soldée (§ 4.3).
CREATE FUNCTION "folie_shop"."purchase_order_identity_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.purchase_order ne se supprime pas : annulez-la.';
  END IF;
  IF OLD."status" IN ('cancelled', 'closed') THEN
    RAISE EXCEPTION 'folie_shop.purchase_order % est terminée (%) : elle ne change plus.', OLD."reference", OLD."status";
  END IF;
  IF ROW(NEW."id", NEW."reference", NEW."supplier_id", NEW."currency_code", NEW."drafted_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."reference", OLD."supplier_id", OLD."currency_code", OLD."drafted_at") THEN
    RAISE EXCEPTION 'folie_shop.purchase_order % garde sa référence, son fournisseur et sa devise.', OLD."reference";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_order_identity_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."purchase_order"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."purchase_order_identity_kept"();
