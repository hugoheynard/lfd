-- LES INVENTAIRES, LES PERTES ET LES VENTES DE BOUTIQUE — lot S6 du plan
-- documentation/folie-shop/plan-stock.md, § 5.8 et § 8.
--
-- Additive : sept types et douze tables neufs dans le schéma `folie_shop`.
-- Aucune donnée existante n'est lue ni réécrite, aucune table existante n'est
-- modifiée, aucun droit n'est accordé. Les clés étrangères qui sortent de ces
-- tables visent `stock_location`, une table du même sous-contexte.
--
-- Les contraintes et les déclencheurs tiennent ce que le domaine tient : les
-- dates suivent l'état ; on ne compte que pendant le comptage ; qui a touché
-- à un inventaire ou déclaré une perte ne l'approuve pas ; validé, abandonné,
-- décidé ou enregistré, un constat est figé ; un seul lot de ventes par
-- boutique et par jour, compléments mis à part ; un seul écart ouvert par
-- boutique et par article. Un TRUNCATE de la base jetable des e2e ne les
-- déclenche pas.
--
-- ⚠️ Retour arrière : les tables et les types restent en place, l'ancien code
-- ne les lit pas. Les mouvements déjà écrits par un inventaire, une perte ou
-- des ventes restent au registre, que l'ancien code sait lire. Un inventaire
-- ou une perte en attente d'approbation attendra le retour du nouveau code :
-- rien n'en est écrit au stock.

-- CreateEnum
CREATE TYPE "folie_shop"."stock_document_series" AS ENUM ('count', 'write_off');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_count_status" AS ENUM ('counting', 'pending_approval', 'validated', 'cancelled');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_count_scope" AS ENUM ('all', 'items', 'bins');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_count_role" AS ENUM ('opened', 'counted', 'finished');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_count_entry_kind" AS ENUM ('scan', 'manual', 'recount');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_write_off_reason" AS ENUM ('damaged', 'stolen', 'lost', 'sample', 'other');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_write_off_status" AS ENUM ('pending_approval', 'posted', 'rejected');

-- CreateTable
CREATE TABLE "folie_shop"."stock_document_counter" (
    "series" "folie_shop"."stock_document_series" NOT NULL,
    "year" INTEGER NOT NULL,
    "last" INTEGER NOT NULL,

    CONSTRAINT "stock_document_counter_pkey" PRIMARY KEY ("series","year")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_approval_threshold" (
    "id" TEXT NOT NULL,
    "amount_millicents" BIGINT NOT NULL,
    "set_by" TEXT NOT NULL,
    "set_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_approval_threshold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_count" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "scope" "folie_shop"."stock_count_scope" NOT NULL,
    "scope_refs" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "folie_shop"."stock_count_status" NOT NULL DEFAULT 'counting',
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),
    "validated_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "approved_by" TEXT,
    "send_back_reason" TEXT,
    "released_holders" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "stock_count_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_count_line" (
    "count_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "bin_code" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "expected" INTEGER NOT NULL,
    "counted" INTEGER,
    "first_balance" INTEGER,
    "last_balance" INTEGER,
    "moved" BOOLEAN NOT NULL DEFAULT false,
    "corrections" INTEGER,
    "counted_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_count_line_pkey" PRIMARY KEY ("count_id","bin_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_count_participant" (
    "count_id" TEXT NOT NULL,
    "staff_user_id" TEXT NOT NULL,
    "role" "folie_shop"."stock_count_role" NOT NULL,

    CONSTRAINT "stock_count_participant_pkey" PRIMARY KEY ("count_id","staff_user_id","role")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_count_entry" (
    "count_id" TEXT NOT NULL,
    "entry_id" TEXT NOT NULL,
    "kind" "folie_shop"."stock_count_entry_kind" NOT NULL,
    "bin_id" TEXT NOT NULL,
    "code" TEXT,
    "item_ref" TEXT,
    "counted" INTEGER,
    "entered_by" TEXT NOT NULL,
    "entered_at" TIMESTAMPTZ(3) NOT NULL,
    "dismissed_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_count_entry_pkey" PRIMARY KEY ("count_id","entry_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_write_off" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "reason" "folie_shop"."stock_write_off_reason" NOT NULL,
    "note" TEXT,
    "status" "folie_shop"."stock_write_off_status" NOT NULL,
    "declared_by" TEXT NOT NULL,
    "declared_at" TIMESTAMPTZ(3) NOT NULL,
    "posted_at" TIMESTAMPTZ(3),
    "approved_by" TEXT,
    "rejected_at" TIMESTAMPTZ(3),
    "rejected_by" TEXT,
    "rejection_reason" TEXT,

    CONSTRAINT "stock_write_off_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_write_off_line" (
    "write_off_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "bin_code" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "stock_write_off_line_pkey" PRIMARY KEY ("write_off_id","bin_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_shop_sales" (
    "id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "sold_on" DATE NOT NULL,
    "supplement" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "released_holders" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "stock_shop_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_shop_sales_line" (
    "shop_sales_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "posted" INTEGER NOT NULL,
    "missing" INTEGER NOT NULL,

    CONSTRAINT "stock_shop_sales_line_pkey" PRIMARY KEY ("shop_sales_id","item_ref")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_discrepancy" (
    "id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),
    "closed_by_count_id" TEXT,

    CONSTRAINT "stock_discrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_discrepancy_origin" (
    "discrepancy_id" TEXT NOT NULL,
    "shop_sales_id" TEXT NOT NULL,
    "pieces" INTEGER NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_discrepancy_origin_pkey" PRIMARY KEY ("discrepancy_id","shop_sales_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_reference_key" ON "folie_shop"."stock_count"("reference");

-- CreateIndex
CREATE INDEX "stock_count_status_opened_at_idx" ON "folie_shop"."stock_count"("status", "opened_at");

-- CreateIndex
CREATE INDEX "stock_count_location_id_status_idx" ON "folie_shop"."stock_count"("location_id", "status");

-- CreateIndex
CREATE INDEX "stock_count_line_item_ref_idx" ON "folie_shop"."stock_count_line"("item_ref");

-- CreateIndex
CREATE UNIQUE INDEX "stock_write_off_reference_key" ON "folie_shop"."stock_write_off"("reference");

-- CreateIndex
CREATE INDEX "stock_write_off_status_declared_at_idx" ON "folie_shop"."stock_write_off"("status", "declared_at");

-- CreateIndex
CREATE INDEX "stock_write_off_location_id_idx" ON "folie_shop"."stock_write_off"("location_id");

-- CreateIndex
CREATE INDEX "stock_shop_sales_location_id_sold_on_idx" ON "folie_shop"."stock_shop_sales"("location_id", "sold_on");

-- CreateIndex
CREATE INDEX "stock_shop_sales_sold_on_idx" ON "folie_shop"."stock_shop_sales"("sold_on");

-- CreateIndex
CREATE INDEX "stock_shop_sales_line_item_ref_idx" ON "folie_shop"."stock_shop_sales_line"("item_ref");

-- CreateIndex
CREATE INDEX "stock_discrepancy_location_id_item_ref_idx" ON "folie_shop"."stock_discrepancy"("location_id", "item_ref");

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_count" ADD CONSTRAINT "stock_count_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_count_line" ADD CONSTRAINT "stock_count_line_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "folie_shop"."stock_count"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_count_participant" ADD CONSTRAINT "stock_count_participant_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "folie_shop"."stock_count"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_count_entry" ADD CONSTRAINT "stock_count_entry_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "folie_shop"."stock_count"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_write_off" ADD CONSTRAINT "stock_write_off_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_write_off_line" ADD CONSTRAINT "stock_write_off_line_write_off_id_fkey" FOREIGN KEY ("write_off_id") REFERENCES "folie_shop"."stock_write_off"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_shop_sales" ADD CONSTRAINT "stock_shop_sales_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_shop_sales_line" ADD CONSTRAINT "stock_shop_sales_line_shop_sales_id_fkey" FOREIGN KEY ("shop_sales_id") REFERENCES "folie_shop"."stock_shop_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_discrepancy" ADD CONSTRAINT "stock_discrepancy_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_discrepancy" ADD CONSTRAINT "stock_discrepancy_closed_by_count_id_fkey" FOREIGN KEY ("closed_by_count_id") REFERENCES "folie_shop"."stock_count"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_discrepancy_origin" ADD CONSTRAINT "stock_discrepancy_origin_discrepancy_id_fkey" FOREIGN KEY ("discrepancy_id") REFERENCES "folie_shop"."stock_discrepancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_discrepancy_origin" ADD CONSTRAINT "stock_discrepancy_origin_shop_sales_id_fkey" FOREIGN KEY ("shop_sales_id") REFERENCES "folie_shop"."stock_shop_sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."stock_document_counter"
  ADD CONSTRAINT "stock_document_counter_last_positive" CHECK ("last" > 0);

ALTER TABLE "folie_shop"."stock_approval_threshold"
  ADD CONSTRAINT "stock_approval_threshold_single" CHECK ("id" = 'company'),
  ADD CONSTRAINT "stock_approval_threshold_not_negative" CHECK ("amount_millicents" >= 0);

ALTER TABLE "folie_shop"."stock_count"
  ADD CONSTRAINT "stock_count_reference_shape" CHECK ("reference" ~ '^INV-[0-9]{4}-[0-9]{4,}$'),
  ADD CONSTRAINT "stock_count_scope_refs_by_scope" CHECK (
    "scope_refs" IS NOT NULL AND ("scope" = 'all') = (cardinality("scope_refs") = 0)
  ),
  ADD CONSTRAINT "stock_count_released_filled" CHECK ("released_holders" IS NOT NULL),
  ADD CONSTRAINT "stock_count_dates_by_status" CHECK (
    ("status" = 'counting' AND "finished_at" IS NULL AND "validated_at" IS NULL AND "cancelled_at" IS NULL)
    OR ("status" = 'pending_approval' AND "finished_at" IS NOT NULL AND "validated_at" IS NULL
      AND "cancelled_at" IS NULL)
    OR ("status" = 'validated' AND "finished_at" IS NOT NULL AND "validated_at" IS NOT NULL
      AND "cancelled_at" IS NULL)
    OR ("status" = 'cancelled' AND "validated_at" IS NULL AND "cancelled_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "stock_count_approved_once_validated" CHECK (
    "approved_by" IS NULL OR "status" = 'validated'
  );

-- Un NULL rendrait la comparaison inconnue, donc acceptée : chaque cas dit ses
-- NULL.
ALTER TABLE "folie_shop"."stock_count_line"
  ADD CONSTRAINT "stock_count_line_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_count_line_counted_complete" CHECK (
    ("counted" IS NULL AND "first_balance" IS NULL AND "last_balance" IS NULL
      AND "corrections" IS NULL AND "counted_at" IS NULL AND NOT "moved")
    OR ("counted" IS NOT NULL AND "first_balance" IS NOT NULL AND "last_balance" IS NOT NULL
      AND "corrections" IS NOT NULL AND "counted_at" IS NOT NULL
      AND "counted" >= 0 AND "corrections" >= 0)
  );

ALTER TABLE "folie_shop"."stock_count_entry"
  ADD CONSTRAINT "stock_count_entry_id_filled" CHECK (length("entry_id") BETWEEN 1 AND 64),
  ADD CONSTRAINT "stock_count_entry_by_kind" CHECK (
    ("kind" = 'scan' AND "code" IS NOT NULL AND "counted" IS NULL)
    OR ("kind" = 'manual' AND "code" IS NULL AND "item_ref" IS NOT NULL
      AND "counted" IS NOT NULL AND "counted" >= 0)
    OR ("kind" = 'recount' AND "code" IS NULL AND "item_ref" IS NOT NULL AND "counted" IS NULL)
  ),
  ADD CONSTRAINT "stock_count_entry_dismissed_unknown" CHECK (
    "dismissed_at" IS NULL OR "item_ref" IS NULL
  );

ALTER TABLE "folie_shop"."stock_write_off"
  ADD CONSTRAINT "stock_write_off_reference_shape" CHECK ("reference" ~ '^PER-[0-9]{4}-[0-9]{4,}$'),
  ADD CONSTRAINT "stock_write_off_other_explained" CHECK ("reason" <> 'other' OR "note" IS NOT NULL),
  ADD CONSTRAINT "stock_write_off_decision_by_status" CHECK (
    ("status" = 'pending_approval' AND "posted_at" IS NULL AND "approved_by" IS NULL
      AND "rejected_at" IS NULL AND "rejected_by" IS NULL AND "rejection_reason" IS NULL)
    OR ("status" = 'posted' AND "posted_at" IS NOT NULL
      AND "rejected_at" IS NULL AND "rejected_by" IS NULL AND "rejection_reason" IS NULL)
    OR ("status" = 'rejected' AND "posted_at" IS NULL AND "approved_by" IS NULL
      AND "rejected_at" IS NOT NULL AND "rejected_by" IS NOT NULL AND "rejection_reason" IS NOT NULL)
  ),
  ADD CONSTRAINT "stock_write_off_four_eyes" CHECK (
    "approved_by" IS NULL OR "approved_by" <> "declared_by"
  );

ALTER TABLE "folie_shop"."stock_write_off_line"
  ADD CONSTRAINT "stock_write_off_line_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_write_off_line_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "folie_shop"."stock_shop_sales"
  ADD CONSTRAINT "stock_shop_sales_released_filled" CHECK ("released_holders" IS NOT NULL);

ALTER TABLE "folie_shop"."stock_shop_sales_line"
  ADD CONSTRAINT "stock_shop_sales_line_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_shop_sales_line_accounted" CHECK (
    "quantity" > 0 AND "posted" >= 0 AND "missing" >= 0 AND "posted" + "missing" = "quantity"
  );

ALTER TABLE "folie_shop"."stock_discrepancy"
  ADD CONSTRAINT "stock_discrepancy_item_filled" CHECK (length("item_ref") > 0),
  ADD CONSTRAINT "stock_discrepancy_closed_by_count" CHECK (
    ("closed_at" IS NULL) = ("closed_by_count_id" IS NULL)
  );

ALTER TABLE "folie_shop"."stock_discrepancy_origin"
  ADD CONSTRAINT "stock_discrepancy_origin_pieces_positive" CHECK ("pieces" > 0);

-- Un second lot du même jour se dit complément (§ 8).
CREATE UNIQUE INDEX "stock_shop_sales_single_day"
  ON "folie_shop"."stock_shop_sales"("location_id", "sold_on") WHERE NOT "supplement";

-- Un article n'a qu'un écart ouvert par boutique (§ 8).
CREATE UNIQUE INDEX "stock_discrepancy_single_open"
  ON "folie_shop"."stock_discrepancy"("location_id", "item_ref") WHERE "closed_at" IS NULL;

-- Un inventaire garde son emplacement et son périmètre, ne saute aucune étape,
-- et ne s'approuve pas par qui y a touché (§ 5.8, les quatre yeux).
CREATE FUNCTION "folie_shop"."stock_count_steps"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_count ne se supprime pas : il s''abandonne.';
  END IF;
  IF OLD."status" IN ('validated', 'cancelled') THEN
    RAISE EXCEPTION 'folie_shop.stock_count % est terminé : il ne change plus.', OLD."reference";
  END IF;
  IF ROW(NEW."id", NEW."reference", NEW."location_id", NEW."scope", NEW."scope_refs", NEW."opened_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."reference", OLD."location_id", OLD."scope", OLD."scope_refs", OLD."opened_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_count % garde son numéro, son emplacement et son périmètre.', OLD."reference";
  END IF;
  IF OLD."status" = 'pending_approval' AND NEW."status" = 'validated' AND (
    NEW."approved_by" IS NULL OR EXISTS (
      SELECT 1 FROM "folie_shop"."stock_count_participant"
       WHERE "count_id" = NEW."id" AND "staff_user_id" = NEW."approved_by"
    )
  ) THEN
    RAISE EXCEPTION 'folie_shop.stock_count % : une autre personne l''approuve.', OLD."reference";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_count_steps"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_count"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_count_steps"();

-- Ce qu'un inventaire porte ne s'écrit que pendant le comptage ; rien ne s'en
-- efface.
CREATE FUNCTION "folie_shop"."stock_count_part_open"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  count_status "folie_shop"."stock_count_status";
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.% ne s''efface pas : recomptez la ligne.', TG_TABLE_NAME;
  END IF;
  SELECT "status" INTO count_status FROM "folie_shop"."stock_count" WHERE "id" = NEW."count_id";
  IF count_status <> 'counting' THEN
    RAISE EXCEPTION 'folie_shop.% : l''inventaire est %, son comptage est fermé.', TG_TABLE_NAME, count_status;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_count_line_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_count_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_count_part_open"();

CREATE TRIGGER "stock_count_entry_open"
  BEFORE INSERT OR UPDATE OR DELETE ON "folie_shop"."stock_count_entry"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_count_part_open"();

-- Une saisie ne change pas ; un code inconnu s'écarte, une fois (§ 6).
CREATE FUNCTION "folie_shop"."stock_count_entry_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."dismissed_at" IS NOT NULL OR NEW."dismissed_at" IS NULL
     OR ROW(NEW."count_id", NEW."entry_id", NEW."kind", NEW."bin_id", NEW."code", NEW."item_ref", NEW."counted", NEW."entered_by", NEW."entered_at")
     IS DISTINCT FROM
     ROW(OLD."count_id", OLD."entry_id", OLD."kind", OLD."bin_id", OLD."code", OLD."item_ref", OLD."counted", OLD."entered_by", OLD."entered_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_count_entry ne change pas : recomptez la ligne.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_count_entry_kept"
  BEFORE UPDATE ON "folie_shop"."stock_count_entry"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_count_entry_kept"();

-- Une perte ne se décide qu'une fois, et garde ce qu'on a déclaré (§ 5.8).
CREATE FUNCTION "folie_shop"."stock_write_off_decided_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_write_off ne se supprime pas : elle se refuse.';
  END IF;
  IF OLD."status" <> 'pending_approval' THEN
    RAISE EXCEPTION 'folie_shop.stock_write_off % est décidée : elle ne change plus.', OLD."reference";
  END IF;
  IF ROW(NEW."id", NEW."reference", NEW."location_id", NEW."reason", NEW."note", NEW."declared_by", NEW."declared_at")
     IS DISTINCT FROM
     ROW(OLD."id", OLD."reference", OLD."location_id", OLD."reason", OLD."note", OLD."declared_by", OLD."declared_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_write_off % garde sa déclaration.', OLD."reference";
  END IF;
  IF NEW."status" = 'posted' AND NEW."approved_by" IS NULL THEN
    RAISE EXCEPTION 'folie_shop.stock_write_off % : une autre personne l''approuve.', OLD."reference";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_write_off_decided_once"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_write_off"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_write_off_decided_once"();

-- Ce qui s'écrit une fois : qui a compté, ce qui est perdu, ce qui est vendu,
-- d'où vient un écart.
CREATE FUNCTION "folie_shop"."stock_statement_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.% est un constat : il ne change ni ne s''efface.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "stock_count_participant_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_count_participant"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_write_off_line_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_write_off_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_shop_sales_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_shop_sales"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_shop_sales_line_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_shop_sales_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

CREATE TRIGGER "stock_discrepancy_origin_kept"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_discrepancy_origin"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_statement_kept"();

-- Un écart se ferme, une fois ; il ne se rouvre ni ne s'efface (§ 8).
CREATE FUNCTION "folie_shop"."stock_discrepancy_closed_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_shop.stock_discrepancy ne s''efface pas : un inventaire le ferme.';
  END IF;
  IF OLD."closed_at" IS NOT NULL
     OR ROW(NEW."id", NEW."location_id", NEW."item_ref", NEW."opened_at")
     IS DISTINCT FROM ROW(OLD."id", OLD."location_id", OLD."item_ref", OLD."opened_at") THEN
    RAISE EXCEPTION 'folie_shop.stock_discrepancy % est fermé ou garde son article.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "stock_discrepancy_closed_once"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_discrepancy"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_discrepancy_closed_once"();
