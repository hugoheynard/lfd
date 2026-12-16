-- LES RETOURS AU FOURNISSEUR ET LES CONTRE-PASSATIONS DE LA FOLIE SHOP — lot S7
-- du plan documentation/folie-shop/plan-stock.md, § 4.5, § 4.7, § 4.8 et § 9.3.
--
-- Additive : trois types et trois tables neufs dans le schéma `folie_shop` ;
-- deux colonnes facultatives sur `landed_cost` et sur `supplier_invoice`.
-- Aucune donnée existante n'est réécrite, aucun droit n'est accordé. Deux
-- règles s'ASSOUPLISSENT : une facture validée peut passer à `reversed`, et le
-- numéro d'une facture contre-passée redevient libre comme celui d'une annulée.
-- Aucune ligne existante ne peut y contrevenir. `location_id` et `bin_id` d'une
-- ligne de retour visent le stock par identifiant opaque : aucune clé étrangère
-- ne traverse les sous-contextes.
--
-- Deux fonctions de déclencheur sont REMPLACÉES (`landed_cost_kept`,
-- `supplier_invoice_kept`) et trois créées : elles tiennent ce que le domaine
-- tient. Un frais tardif et une facture validée se contre-passent une fois, sans que
-- le reste de la ligne bouge ; un retour suit son état, ses lignes se figent à
-- l'expédition et son avoir ne change jamais. Un TRUNCATE de la base jetable
-- des e2e ne les déclenche pas.
--
-- Deux unicités que Prisma ne sait pas décrire : le numéro d'une facture parmi
-- les brouillons et les validées, et celui d'un avoir, par fournisseur.
--
-- ⚠️ Retour arrière : les tables, les types et les colonnes restent en place,
-- l'ancien code ne les lit pas. Les mouvements `supplier_return` et les écarts
-- déjà écrits restent, et `stock_value` les contient : l'ancien code sait lire
-- les deux. Un retour expédié attendra le nouveau code pour être soldé.

-- CreateEnum
CREATE TYPE "folie_shop"."supplier_return_status" AS ENUM ('draft', 'shipped', 'settled', 'cancelled');

-- CreateEnum
CREATE TYPE "folie_shop"."supplier_return_reason" AS ENUM ('defect', 'wrong_item', 'surplus');

-- CreateEnum
CREATE TYPE "folie_shop"."supplier_return_outcome" AS ENUM ('credited', 'refused');

-- AlterTable
ALTER TABLE "folie_shop"."landed_cost" ADD COLUMN "reversed_at" TIMESTAMPTZ(3),
ADD COLUMN "reversal_reason" TEXT,
ADD CONSTRAINT "landed_cost_reversal_late_only" CHECK (
    ("reversed_at" IS NULL AND "reversal_reason" IS NULL)
    OR ("reversed_at" IS NOT NULL AND "late" AND length("reversal_reason") BETWEEN 1 AND 300 AND "reversal_reason" IS NOT NULL)
);

-- AlterTable
ALTER TABLE "folie_shop"."supplier_invoice" ADD COLUMN "reversed_at" TIMESTAMPTZ(3),
ADD COLUMN "reversal_reason" TEXT,
DROP CONSTRAINT "supplier_invoice_dates_by_status",
ADD CONSTRAINT "supplier_invoice_dates_by_status" CHECK (
    ("status" = 'draft' AND "validated_at" IS NULL AND "cancelled_at" IS NULL AND "reversed_at" IS NULL)
    OR ("status" = 'validated' AND "validated_at" IS NOT NULL AND "cancelled_at" IS NULL AND "reversed_at" IS NULL)
    OR ("status" = 'cancelled' AND "validated_at" IS NULL AND "cancelled_at" IS NOT NULL AND "reversed_at" IS NULL)
    OR ("status" = 'reversed' AND "validated_at" IS NOT NULL AND "cancelled_at" IS NULL AND "reversed_at" IS NOT NULL)
),
ADD CONSTRAINT "supplier_invoice_reversal_reason" CHECK (
    ("reversed_at" IS NULL AND "reversal_reason" IS NULL)
    OR ("reversed_at" IS NOT NULL AND "reversal_reason" IS NOT NULL AND length("reversal_reason") BETWEEN 1 AND 300)
);

-- Le numéro d'une facture annulée ou contre-passée redevient libre (§ 4.7).
DROP INDEX "folie_shop"."supplier_invoice_number";
CREATE UNIQUE INDEX "supplier_invoice_number" ON "folie_shop"."supplier_invoice"("supplier_id", lower("number")) WHERE "status" IN ('draft', 'validated');

-- CreateTable
CREATE TABLE "folie_shop"."supplier_return" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "order_id" TEXT,
    "status" "folie_shop"."supplier_return_status" NOT NULL DEFAULT 'draft',
    "outcome" "folie_shop"."supplier_return_outcome",
    "refusal_reason" TEXT,
    "drafted_at" TIMESTAMPTZ(3) NOT NULL,
    "shipped_at" TIMESTAMPTZ(3),
    "settled_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "supplier_return_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_return_dates_by_status" CHECK (
        ("status" = 'draft' AND "shipped_at" IS NULL AND "settled_at" IS NULL AND "cancelled_at" IS NULL)
        OR ("status" = 'shipped' AND "shipped_at" IS NOT NULL AND "settled_at" IS NULL AND "cancelled_at" IS NULL)
        OR ("status" = 'settled' AND "shipped_at" IS NOT NULL AND "settled_at" IS NOT NULL AND "cancelled_at" IS NULL)
        OR ("status" = 'cancelled' AND "shipped_at" IS NULL AND "settled_at" IS NULL AND "cancelled_at" IS NOT NULL)
    ),
    CONSTRAINT "supplier_return_outcome_when_settled" CHECK (("status" = 'settled') = ("outcome" IS NOT NULL)),
    CONSTRAINT "supplier_return_refusal_reason" CHECK (
        ("refusal_reason" IS NULL AND "outcome" IS DISTINCT FROM 'refused')
        OR ("refusal_reason" IS NOT NULL AND "outcome" IS NOT DISTINCT FROM 'refused' AND length("refusal_reason") BETWEEN 1 AND 300)
    )
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_return_line" (
    "return_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "location_name" TEXT NOT NULL,
    "bin_code" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,
    "reason" "folie_shop"."supplier_return_reason" NOT NULL,
    "value_millicents" BIGINT,

    CONSTRAINT "supplier_return_line_pkey" PRIMARY KEY ("return_id","location_id","bin_id","item_ref"),
    CONSTRAINT "supplier_return_line_item_filled" CHECK (length("item_ref") > 0),
    CONSTRAINT "supplier_return_line_position_positive" CHECK ("position" > 0),
    CONSTRAINT "supplier_return_line_pieces_positive" CHECK ("pieces" > 0),
    CONSTRAINT "supplier_return_line_value_not_negative" CHECK ("value_millicents" >= 0)
);

-- CreateTable
CREATE TABLE "folie_shop"."supplier_credit" (
    "return_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "issued_on" DATE NOT NULL,
    "currency_code" TEXT NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "per_euro_micros" BIGINT NOT NULL,
    "value_millicents" BIGINT NOT NULL,

    CONSTRAINT "supplier_credit_pkey" PRIMARY KEY ("return_id"),
    CONSTRAINT "supplier_credit_number_filled" CHECK ("number" = btrim("number") AND length("number") BETWEEN 1 AND 64),
    CONSTRAINT "supplier_credit_currency_shape" CHECK ("currency_code" ~ '^[A-Z]{3}$'),
    CONSTRAINT "supplier_credit_amount_positive" CHECK ("amount_minor" > 0),
    CONSTRAINT "supplier_credit_rate_positive" CHECK ("per_euro_micros" > 0),
    CONSTRAINT "supplier_credit_value_not_negative" CHECK ("value_millicents" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "supplier_return_reference_key" ON "folie_shop"."supplier_return"("reference");

-- CreateIndex
CREATE INDEX "supplier_return_supplier_id_status_idx" ON "folie_shop"."supplier_return"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "supplier_return_status_drafted_at_idx" ON "folie_shop"."supplier_return"("status", "drafted_at");

-- CreateIndex
CREATE INDEX "supplier_return_order_id_idx" ON "folie_shop"."supplier_return"("order_id");

-- Un numéro d'avoir par fournisseur, sans égard à la casse (§ 4.8).
CREATE UNIQUE INDEX "supplier_credit_number" ON "folie_shop"."supplier_credit"("supplier_id", lower("number"));

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_return" ADD CONSTRAINT "supplier_return_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_return" ADD CONSTRAINT "supplier_return_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "folie_shop"."purchase_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_return_line" ADD CONSTRAINT "supplier_return_line_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "folie_shop"."supplier_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_credit" ADD CONSTRAINT "supplier_credit_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "folie_shop"."supplier_return"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."supplier_credit" ADD CONSTRAINT "supplier_credit_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "folie_shop"."supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Un frais ordinaire se retire ; un frais tardif se contre-passe ; chacun une
-- fois, et rien d'autre ne bouge (§ 4.5).
CREATE OR REPLACE FUNCTION "folie_shop"."landed_cost_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW."id", NEW."shipment_id", NEW."kind", NEW."amount_cents", NEW."invoice_reference", NEW."allocation", NEW."added_at", NEW."late")
       IS NOT DISTINCT FROM
       ROW(OLD."id", OLD."shipment_id", OLD."kind", OLD."amount_cents", OLD."invoice_reference", OLD."allocation", OLD."added_at", OLD."late") THEN
      IF NOT OLD."late" AND OLD."withdrawn_at" IS NULL AND NEW."withdrawn_at" IS NOT NULL AND NEW."reversed_at" IS NULL THEN
        RETURN NEW;
      END IF;
      IF OLD."late" AND OLD."reversed_at" IS NULL AND NEW."reversed_at" IS NOT NULL AND NEW."withdrawn_at" IS NULL THEN
        RETURN NEW;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION 'folie_shop.landed_cost ne change pas : retirez le frais et saisissez le bon, ou contre-passez-le s''il est tardif.';
END;
$$;

-- Une facture garde son fournisseur et sa devise. Validée, elle ne peut plus
-- que se contre-passer, une fois, sans que le reste change (§ 4.7).
CREATE OR REPLACE FUNCTION "folie_shop"."supplier_invoice_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.supplier_invoice ne se supprime pas : annulez le brouillon.';
  END IF;
  IF ROW(NEW."id", NEW."supplier_id", NEW."currency_code", NEW."drafted_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."supplier_id", OLD."currency_code", OLD."drafted_at") THEN
    RAISE EXCEPTION 'folie_shop.supplier_invoice % garde son fournisseur et sa devise.', OLD."id";
  END IF;
  IF OLD."status" = 'draft' AND NEW."status" <> 'reversed' THEN
    RETURN NEW;
  END IF;
  IF OLD."status" = 'validated' AND NEW."status" = 'reversed'
     AND ROW(NEW."number", NEW."issued_on", NEW."validated_at")
     IS NOT DISTINCT FROM ROW(OLD."number", OLD."issued_on", OLD."validated_at") THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'folie_shop.supplier_invoice % n''est plus un brouillon : elle ne change plus. Validée, elle se contre-passe une fois.', OLD."id";
END;
$$;

-- Un retour suit son état : brouillon, expédié, soldé ; ou brouillon, abandonné (§ 4.8).
CREATE FUNCTION "folie_shop"."supplier_return_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.supplier_return ne se supprime pas : abandonnez le brouillon.';
  END IF;
  IF ROW(NEW."id", NEW."reference", NEW."supplier_id", NEW."order_id", NEW."drafted_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."reference", OLD."supplier_id", OLD."order_id", OLD."drafted_at") THEN
    RAISE EXCEPTION 'folie_shop.supplier_return % garde son numéro, son fournisseur et sa commande.', OLD."id";
  END IF;
  IF OLD."status" = 'draft' AND NEW."status" IN ('draft', 'cancelled') THEN
    RETURN NEW;
  END IF;
  IF OLD."status" = 'draft' AND NEW."status" = 'shipped' THEN
    IF NOT EXISTS (SELECT 1 FROM "folie_shop"."supplier_return_line" WHERE "return_id" = OLD."id")
       OR EXISTS (SELECT 1 FROM "folie_shop"."supplier_return_line" WHERE "return_id" = OLD."id" AND "value_millicents" IS NULL) THEN
      RAISE EXCEPTION 'folie_shop.supplier_return % part avec ses lignes et la valeur sortie de chacune.', OLD."id";
    END IF;
    RETURN NEW;
  END IF;
  IF OLD."status" = 'shipped' AND NEW."status" = 'settled' AND NEW."shipped_at" = OLD."shipped_at" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'folie_shop.supplier_return % ne revient pas sur son état.', OLD."id";
END;
$$;

CREATE TRIGGER "supplier_return_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."supplier_return"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_return_kept"();

-- Ses lignes ne bougent qu'en brouillon.
CREATE FUNCTION "folie_shop"."supplier_return_line_draft_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  return_status "folie_shop"."supplier_return_status";
BEGIN
  SELECT "status" INTO return_status FROM "folie_shop"."supplier_return"
   WHERE "id" = COALESCE(NEW."return_id", OLD."return_id");
  IF return_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'folie_shop.supplier_return_line : le retour n''est plus un brouillon, ses lignes sont figées.';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER "supplier_return_line_draft_only"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."supplier_return_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_return_line_draft_only"();

-- Un avoir solde un retour : il s'écrit une fois.
CREATE FUNCTION "folie_shop"."supplier_credit_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.supplier_credit ne change pas : il a soldé son retour.';
END;
$$;

CREATE TRIGGER "supplier_credit_append_only"
  BEFORE UPDATE OR DELETE ON "folie_shop"."supplier_credit"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."supplier_credit_append_only"();
