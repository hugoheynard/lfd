-- LES SAISONS, LE BUDGET D'ACHAT, LE PLAN DE VENTES ET LES RÉGLAGES DES
-- PRÉVISIONS — lot S8 du plan documentation/folie-shop/plan-stock.md, § 10.3 et
-- § 10.3 bis.
--
-- Additive : dix tables neuves, et une colonne nullable sur les commandes
-- fournisseur. Aucune donnée existante n'est lue ni réécrite, aucun droit n'est
-- accordé. Une commande déjà passée n'a pas de saison, et n'en prendra pas :
-- elle ne pèse sur aucun budget.
--
-- L'index de `purchase_order` se pose sans CONCURRENTLY : la table est petite.
--
-- ⚠️ Retour arrière : tout reste en place, l'ancien code ne le lit pas. Une
-- commande passée par lui n'est confrontée à aucun budget.

-- AlterTable
ALTER TABLE "folie_shop"."purchase_order" ADD COLUMN     "season_id" TEXT;

-- CreateTable
CREATE TABLE "folie_shop"."season" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "buying_from" DATE NOT NULL,
    "buying_to" DATE NOT NULL,
    "sales_from" DATE NOT NULL,
    "sales_to" DATE NOT NULL,
    "status" "folie_shop"."purchasing_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "season_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."season_product" (
    "season_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "carry_over" BOOLEAN NOT NULL,
    "target_pieces" INTEGER,
    "reference_product_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "season_product_pkey" PRIMARY KEY ("season_id","product_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."season_plan_rate" (
    "season_id" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "per_euro_micros" BIGINT NOT NULL,

    CONSTRAINT "season_plan_rate_pkey" PRIMARY KEY ("season_id","currency_code")
);

-- CreateTable
CREATE TABLE "folie_shop"."season_budget" (
    "season_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "budget_cents" BIGINT NOT NULL,

    CONSTRAINT "season_budget_pkey" PRIMARY KEY ("season_id","category_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."order_budget_acceptance" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "season_id" TEXT NOT NULL,
    "accepted_by" TEXT NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_budget_acceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."order_budget_acceptance_line" (
    "acceptance_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "budget_cents" BIGINT NOT NULL,
    "engaged_cents" BIGINT NOT NULL,
    "received_cents" BIGINT NOT NULL,
    "order_cents" BIGINT NOT NULL,
    "overrun_cents" BIGINT,

    CONSTRAINT "order_budget_acceptance_line_pkey" PRIMARY KEY ("acceptance_id","category_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."order_budget_acceptance_uncounted" (
    "acceptance_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "amount_minor" BIGINT NOT NULL,

    CONSTRAINT "order_budget_acceptance_uncounted_pkey" PRIMARY KEY ("acceptance_id","category_id","currency_code")
);

-- CreateTable
CREATE TABLE "folie_shop"."size_curve" (
    "category_id" TEXT NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "size_curve_pkey" PRIMARY KEY ("category_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."size_curve_weight" (
    "category_id" TEXT NOT NULL,
    "size_code" TEXT NOT NULL,
    "weight" INTEGER NOT NULL,

    CONSTRAINT "size_curve_weight_pkey" PRIMARY KEY ("category_id","size_code")
);

-- CreateTable
CREATE TABLE "folie_shop"."purchase_coverage" (
    "category_id" TEXT NOT NULL,
    "weeks" INTEGER NOT NULL,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_coverage_pkey" PRIMARY KEY ("category_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "season_code_key" ON "folie_shop"."season"("code");

-- CreateIndex
CREATE INDEX "season_product_product_id_idx" ON "folie_shop"."season_product"("product_id");

-- CreateIndex
CREATE INDEX "order_budget_acceptance_order_id_accepted_at_idx" ON "folie_shop"."order_budget_acceptance"("order_id", "accepted_at");

-- CreateIndex
CREATE INDEX "order_budget_acceptance_season_id_idx" ON "folie_shop"."order_budget_acceptance"("season_id");

-- CreateIndex
CREATE INDEX "purchase_order_season_id_status_idx" ON "folie_shop"."purchase_order"("season_id", "status");

-- AddForeignKey
ALTER TABLE "folie_shop"."purchase_order" ADD CONSTRAINT "purchase_order_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "folie_shop"."season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."season_product" ADD CONSTRAINT "season_product_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "folie_shop"."season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."season_plan_rate" ADD CONSTRAINT "season_plan_rate_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "folie_shop"."season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."season_budget" ADD CONSTRAINT "season_budget_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "folie_shop"."season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."order_budget_acceptance" ADD CONSTRAINT "order_budget_acceptance_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "folie_shop"."purchase_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."order_budget_acceptance" ADD CONSTRAINT "order_budget_acceptance_season_id_fkey" FOREIGN KEY ("season_id") REFERENCES "folie_shop"."season"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."order_budget_acceptance_line" ADD CONSTRAINT "order_budget_acceptance_line_acceptance_id_fkey" FOREIGN KEY ("acceptance_id") REFERENCES "folie_shop"."order_budget_acceptance"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."order_budget_acceptance_uncounted" ADD CONSTRAINT "order_budget_acceptance_uncounted_acceptance_id_category_i_fkey" FOREIGN KEY ("acceptance_id", "category_id") REFERENCES "folie_shop"."order_budget_acceptance_line"("acceptance_id", "category_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."size_curve_weight" ADD CONSTRAINT "size_curve_weight_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "folie_shop"."size_curve"("category_id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Les formes que le domaine garantit, tenues aussi par la base.
ALTER TABLE "folie_shop"."season"
  ADD CONSTRAINT "season_code_shape" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9-]{1,11}$'),
  ADD CONSTRAINT "season_days_in_order" CHECK (
    "buying_from" <= "buying_to" AND "sales_from" <= "sales_to"
    AND "buying_from" <= "sales_from" AND "buying_to" <= "sales_to"
  );

ALTER TABLE "folie_shop"."season_product"
  ADD CONSTRAINT "season_product_target_positive" CHECK ("target_pieces" IS NULL OR "target_pieces" > 0),
  ADD CONSTRAINT "season_product_not_its_reference" CHECK (NOT ("product_id" = ANY ("reference_product_ids")));

ALTER TABLE "folie_shop"."season_plan_rate"
  ADD CONSTRAINT "season_plan_rate_positive" CHECK ("per_euro_micros" > 0),
  ADD CONSTRAINT "season_plan_rate_not_euro" CHECK ("currency_code" <> 'EUR');

ALTER TABLE "folie_shop"."season_budget"
  ADD CONSTRAINT "season_budget_not_negative" CHECK ("budget_cents" >= 0);

ALTER TABLE "folie_shop"."order_budget_acceptance_line"
  ADD CONSTRAINT "order_budget_acceptance_line_positive" CHECK ("overrun_cents" IS NULL OR "overrun_cents" > 0);

ALTER TABLE "folie_shop"."order_budget_acceptance_uncounted"
  ADD CONSTRAINT "order_budget_acceptance_uncounted_not_negative" CHECK ("amount_minor" >= 0);

ALTER TABLE "folie_shop"."size_curve_weight"
  ADD CONSTRAINT "size_curve_weight_positive" CHECK ("weight" > 0);

ALTER TABLE "folie_shop"."purchase_coverage"
  ADD CONSTRAINT "purchase_coverage_weeks" CHECK ("weeks" BETWEEN 1 AND 52);

-- Une saison s'archive, elle ne s'efface pas.
CREATE FUNCTION "folie_shop"."season_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.season ne se supprime pas : archivez-la.';
END;
$$;

CREATE TRIGGER "season_kept"
  BEFORE DELETE ON "folie_shop"."season"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."season_kept"();

-- La saison d'une commande se choisit au brouillon : passée, elle pèse sur un budget.
CREATE FUNCTION "folie_shop"."purchase_order_season_draft_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.purchase_order % n''est plus en brouillon : sa saison ne change plus.', OLD."reference";
END;
$$;

CREATE TRIGGER "purchase_order_season_draft_only"
  BEFORE UPDATE ON "folie_shop"."purchase_order"
  FOR EACH ROW
  WHEN (OLD."status" <> 'draft' AND NEW."season_id" IS DISTINCT FROM OLD."season_id")
  EXECUTE FUNCTION "folie_shop"."purchase_order_season_draft_only"();

-- Un accord reste écrit tel quel : le suivant le remplace.
CREATE FUNCTION "folie_shop"."order_budget_acceptance_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.% est en ajout seulement.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "order_budget_acceptance_append_only"
  BEFORE UPDATE OR DELETE ON "folie_shop"."order_budget_acceptance"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."order_budget_acceptance_append_only"();

CREATE TRIGGER "order_budget_acceptance_line_append_only"
  BEFORE UPDATE OR DELETE ON "folie_shop"."order_budget_acceptance_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."order_budget_acceptance_append_only"();

CREATE TRIGGER "order_budget_acceptance_uncounted_append_only"
  BEFORE UPDATE OR DELETE ON "folie_shop"."order_budget_acceptance_uncounted"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."order_budget_acceptance_append_only"();
