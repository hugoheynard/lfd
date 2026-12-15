-- LES FACTURES FOURNISSEUR ET LES COÛTS CONNUS APRÈS LA RÉCEPTION — lot S7 du
-- plan documentation/folie-shop/plan-stock.md, § 4.5, § 4.7 et § 9.2.
--
-- Additive : deux types et quatre tables neufs dans le schéma `folie_shop`, et
-- une colonne `landed_cost.late` qui vaut faux pour les frais déjà saisis (ils
-- l'ont tous été avant la réception). Aucune donnée existante n'est réécrite,
-- aucune contrainte n'est resserrée, aucun droit n'est accordé. Les écarts de
-- coût appartiennent au stock, les factures aux achats : aucune clé étrangère
-- ne va de l'un à l'autre.
--
-- Les déclencheurs tiennent ce que le domaine tient : un écart de coût ne se
-- réécrit pas ; une facture validée ou annulée est figée, elle, ses lignes et
-- ses écarts acceptés. Un TRUNCATE de la base jetable des e2e ne les déclenche
-- pas.
--
-- Une unicité PARTIELLE, que Prisma ne sait pas décrire : le numéro d'une
-- facture, par fournisseur, parmi celles qui ne sont pas annulées.
--
-- ⚠️ Retour arrière : les tables, les types et la colonne restent en place,
-- l'ancien code ne les lit pas. Les mouvements `revaluation` déjà écrits
-- restent au registre, et `stock_value` les contient : l'ancien code sait lire
-- les deux.

-- CreateEnum
CREATE TYPE "folie_shop"."supplier_invoice_status" AS ENUM ('draft', 'validated', 'cancelled');

-- CreateEnum
CREATE TYPE "folie_shop"."supplier_invoice_gap_kind" AS ENUM ('unreceived', 'price', 'uninvoiced');

-- AlterTable
ALTER TABLE "folie_shop"."landed_cost" ADD COLUMN "late" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "folie_shop"."stock_cost_variance" (
    "id" TEXT NOT NULL,
    "item_ref" TEXT,
    "amount_millicents" BIGINT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "actor_type" TEXT NOT NULL,
    "actor_id" TEXT,

    CONSTRAINT "stock_cost_variance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_cost_variance_item_filled" CHECK ("item_ref" IS NULL OR length("item_ref") > 0),
    CONSTRAINT "stock_cost_variance_not_null" CHECK ("amount_millicents" <> 0)
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_invoice" (
    "id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "issued_on" DATE NOT NULL,
    "currency_code" TEXT NOT NULL,
    "status" "folie_shop"."supplier_invoice_status" NOT NULL DEFAULT 'draft',
    "drafted_at" TIMESTAMPTZ(3) NOT NULL,
    "validated_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "supplier_invoice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_invoice_number_filled" CHECK ("number" = btrim("number") AND length("number") BETWEEN 1 AND 64),
    CONSTRAINT "supplier_invoice_currency_shape" CHECK ("currency_code" ~ '^[A-Z]{3}$'),
    CONSTRAINT "supplier_invoice_dates_by_status" CHECK (
        ("status" = 'draft' AND "validated_at" IS NULL AND "cancelled_at" IS NULL)
        OR ("status" = 'validated' AND "validated_at" IS NOT NULL AND "cancelled_at" IS NULL)
        OR ("status" = 'cancelled' AND "validated_at" IS NULL AND "cancelled_at" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_invoice_line" (
    "invoice_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "pieces" INTEGER NOT NULL,
    "unit_price_minor" INTEGER NOT NULL,
    "ordered_pieces" INTEGER,
    "received_pieces" INTEGER,
    "invoiced_before_pieces" INTEGER,

    CONSTRAINT "supplier_invoice_line_pkey" PRIMARY KEY ("invoice_id","order_item_id"),
    CONSTRAINT "supplier_invoice_line_position_positive" CHECK ("position" > 0),
    CONSTRAINT "supplier_invoice_line_pieces_positive" CHECK ("pieces" > 0),
    CONSTRAINT "supplier_invoice_line_price_not_negative" CHECK ("unit_price_minor" >= 0),
    CONSTRAINT "supplier_invoice_line_settled_together" CHECK (
        ("ordered_pieces" IS NULL AND "received_pieces" IS NULL AND "invoiced_before_pieces" IS NULL)
        OR ("ordered_pieces" >= 0 AND "received_pieces" >= 0 AND "invoiced_before_pieces" >= 0)
    )
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_invoice_gap" (
    "invoice_id" TEXT NOT NULL,
    "order_item_id" TEXT NOT NULL,
    "kind" "folie_shop"."supplier_invoice_gap_kind" NOT NULL,
    "pieces" INTEGER NOT NULL,
    "unit_gap_minor" INTEGER,
    "reason" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_invoice_gap_pkey" PRIMARY KEY ("invoice_id","order_item_id","kind"),
    CONSTRAINT "supplier_invoice_gap_pieces_positive" CHECK ("pieces" > 0),
    CONSTRAINT "supplier_invoice_gap_price_by_kind" CHECK (
        ("kind" = 'price' AND "unit_gap_minor" IS NOT NULL AND "unit_gap_minor" <> 0)
        OR ("kind" <> 'price' AND "unit_gap_minor" IS NULL)
    ),
    CONSTRAINT "supplier_invoice_gap_reason_filled" CHECK (length("reason") BETWEEN 1 AND 300)
);

-- CreateIndex
CREATE INDEX "stock_cost_variance_item_ref_idx" ON "folie_shop"."stock_cost_variance"("item_ref");

-- CreateIndex
CREATE INDEX "stock_cost_variance_source_type_source_id_idx" ON "folie_shop"."stock_cost_variance"("source_type", "source_id");

-- CreateIndex
CREATE INDEX "stock_cost_variance_occurred_at_idx" ON "folie_shop"."stock_cost_variance"("occurred_at");

-- CreateIndex
CREATE INDEX "supplier_invoice_supplier_id_status_idx" ON "folie_shop"."supplier_invoice"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "supplier_invoice_status_issued_on_idx" ON "folie_shop"."supplier_invoice"("status", "issued_on");

-- CreateIndex
CREATE INDEX "supplier_invoice_line_order_item_id_idx" ON "folie_shop"."supplier_invoice_line"("order_item_id");

-- Un numéro par fournisseur ; une facture annulée rend le sien (§ 4.7).
CREATE UNIQUE INDEX "supplier_invoice_number" ON "folie_shop"."supplier_invoice"("supplier_id", lower("number")) WHERE "status" <> 'cancelled';

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_invoice" ADD CONSTRAINT "supplier_invoice_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_invoice_line" ADD CONSTRAINT "supplier_invoice_line_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "folie_shop"."supplier_invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_invoice_line" ADD CONSTRAINT "supplier_invoice_line_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "folie_shop"."purchase_order_item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_invoice_gap" ADD CONSTRAINT "supplier_invoice_gap_invoice_id_order_item_id_fkey" FOREIGN KEY ("invoice_id", "order_item_id") REFERENCES "folie_shop"."supplier_invoice_line"("invoice_id", "order_item_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Un écart de coût s'écrit une fois (§ 9.3).
CREATE FUNCTION "folie_shop"."stock_cost_variance_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.stock_cost_variance est en ajout seul : un écart de coût ne se réécrit pas.';
END;
$$;

CREATE TRIGGER "stock_cost_variance_append_only"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_cost_variance"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_cost_variance_append_only"();

-- Une facture garde son fournisseur et sa devise ; validée ou annulée, elle ne change plus (§ 4.7).
CREATE FUNCTION "folie_shop"."supplier_invoice_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.supplier_invoice ne se supprime pas : annulez le brouillon.';
  END IF;
  IF OLD."status" <> 'draft' THEN
    RAISE EXCEPTION 'folie_shop.supplier_invoice % est validée ou annulée : elle ne change plus.', OLD."id";
  END IF;
  IF ROW(NEW."id", NEW."supplier_id", NEW."currency_code", NEW."drafted_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."supplier_id", OLD."currency_code", OLD."drafted_at") THEN
    RAISE EXCEPTION 'folie_shop.supplier_invoice % garde son fournisseur et sa devise.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "supplier_invoice_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."supplier_invoice"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_invoice_kept"();

-- Ses lignes et ses écarts acceptés se figent avec elle.
CREATE FUNCTION "folie_shop"."supplier_invoice_part_draft_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  invoice_status "folie_shop"."supplier_invoice_status";
BEGIN
  SELECT "status" INTO invoice_status FROM "folie_shop"."supplier_invoice"
   WHERE "id" = COALESCE(NEW."invoice_id", OLD."invoice_id");
  IF invoice_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'folie_shop.% : la facture n''est plus un brouillon, son contenu est figé.', TG_TABLE_NAME;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "supplier_invoice_line_draft_only"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."supplier_invoice_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_invoice_part_draft_only"();

CREATE TRIGGER "supplier_invoice_gap_draft_only"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."supplier_invoice_gap"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_invoice_part_draft_only"();

-- Un frais tardif a déjà revalorisé le stock : il ne se retire pas, et un frais
-- ne change pas de nature (§ 4.5).
CREATE OR REPLACE FUNCTION "folie_shop"."landed_cost_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."withdrawn_at" IS NULL AND NEW."withdrawn_at" IS NOT NULL AND NOT OLD."late"
       AND ROW(NEW."id", NEW."shipment_id", NEW."kind", NEW."amount_cents", NEW."invoice_reference", NEW."allocation", NEW."added_at", NEW."late")
       IS NOT DISTINCT FROM
       ROW(OLD."id", OLD."shipment_id", OLD."kind", OLD."amount_cents", OLD."invoice_reference", OLD."allocation", OLD."added_at", OLD."late") THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'folie_shop.landed_cost ne change pas : retirez le frais et saisissez le bon.';
END;
$$;
