-- LES PRODUITS DE LA FOLIE SHOP — lot C4 (première moitié) du plan
-- documentation/folie-shop/plan-catalogue.md, § 5.4, § 5.7, § 5.10, § 9.3.
--
-- Cinq tables et deux enums neufs dans le schéma `folie_shop`. Additive :
-- rien d'existant n'est lu, modifié ni resserré. Toutes les clés étrangères
-- restent dans le schéma (produit → catégorie, grille ; déclinaison →
-- taille, couleur, format du MÊME produit ; prix → déclinaison).
--
-- Aucune ligne n'est détruite par l'application : un produit et une
-- déclinaison passent à `deleted`, un format ou une couleur retirés de l'axe
-- gardent leur ligne avec `position` à NULL, d'où `ON DELETE RESTRICT`.
--
-- `product_status` porte déjà `published`, que le lot C6 (publier) servira :
-- ajouter une valeur d'enum plus tard est possible, mais l'écrire ici évite
-- une migration pour un mot déjà décidé (§ 5.7).
--
-- L'unicité d'une combinaison (taille, couleur, format) parmi les déclinaisons
-- non supprimées tient par une COLONNE DÉRIVÉE, `combination_key`, et une clé
-- unique ordinaire `(product_id, combination_key)` : une déclinaison supprimée
-- a une clé NULL et ne gêne personne. Préférée à un index partiel `NULLS NOT
-- DISTINCT`, que Prisma ne sait pas décrire (une entrée de plus dans
-- schema-drift-admitted.json) ; le CHECK `variant_combination_key_derived`
-- interdit à la colonne de mentir sur les trois autres.
--
-- Ce que la base ne dit pas, et pourquoi : « dès qu'un produit a une
-- déclinaison, il en a une par défaut, active ». `default_variant_id` est
-- nullable : un produit né avec ses axes n'a pas encore de déclinaison, et la
-- ligne du produit s'écrit avant celle de la première (clés croisées, un CHECK
-- est immédiat) ; « active » porte sur une autre ligne. Que la déclinaison par
-- défaut appartienne au produit n'est pas dit non plus. L'agrégat tient les
-- deux (`ProductVariants`).
--
-- ⚠️ Retour arrière : les tables restent en place ; l'ancien code ne les lit pas.

-- CreateEnum
CREATE TYPE "folie_shop"."product_status" AS ENUM ('draft', 'published', 'archived', 'deleted');

-- CreateEnum
CREATE TYPE "folie_shop"."variant_status" AS ENUM ('active', 'discontinued', 'deleted');

-- CreateTable
CREATE TABLE "folie_shop"."product" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "category_id" TEXT NOT NULL,
    "size_chart_id" TEXT,
    "default_variant_id" TEXT,
    "status" "folie_shop"."product_status" NOT NULL DEFAULT 'draft',

    CONSTRAINT "product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."product_format" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "label" JSONB NOT NULL,
    "position" INTEGER,

    CONSTRAINT "product_format_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."product_colour" (
    "product_id" TEXT NOT NULL,
    "colour_id" TEXT NOT NULL,
    "position" INTEGER,

    CONSTRAINT "product_colour_pkey" PRIMARY KEY ("product_id","colour_id")
);

-- CreateTable
CREATE TABLE "folie_shop"."variant" (
    "id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "size_id" TEXT,
    "colour_id" TEXT,
    "format_id" TEXT,
    "combination_key" TEXT,
    "price_cents" INTEGER,
    "status" "folie_shop"."variant_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "variant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."variant_price_change" (
    "id" BIGSERIAL NOT NULL,
    "variant_id" TEXT NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL,
    "from_cents" INTEGER,
    "to_cents" INTEGER NOT NULL,

    CONSTRAINT "variant_price_change_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "product_code_key" ON "folie_shop"."product"("code");

-- CreateIndex
CREATE UNIQUE INDEX "product_default_variant_id_key" ON "folie_shop"."product"("default_variant_id");

-- CreateIndex
CREATE INDEX "product_category_id_status_idx" ON "folie_shop"."product"("category_id", "status");

-- CreateIndex
CREATE INDEX "product_format_product_id_idx" ON "folie_shop"."product_format"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_format_id_product_id_key" ON "folie_shop"."product_format"("id", "product_id");

-- CreateIndex
CREATE INDEX "product_colour_colour_id_idx" ON "folie_shop"."product_colour"("colour_id");

-- CreateIndex
CREATE UNIQUE INDEX "variant_sku_key" ON "folie_shop"."variant"("sku");

-- CreateIndex
CREATE INDEX "variant_size_id_idx" ON "folie_shop"."variant"("size_id");

-- CreateIndex
CREATE INDEX "variant_colour_id_idx" ON "folie_shop"."variant"("colour_id");

-- CreateIndex
CREATE INDEX "variant_format_id_product_id_idx" ON "folie_shop"."variant"("format_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "variant_product_id_combination_key_key" ON "folie_shop"."variant"("product_id", "combination_key");

-- CreateIndex
CREATE UNIQUE INDEX "variant_product_id_sequence_key" ON "folie_shop"."variant"("product_id", "sequence");

-- CreateIndex
CREATE INDEX "variant_price_change_variant_id_at_idx" ON "folie_shop"."variant_price_change"("variant_id", "at");

-- AddForeignKey
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "folie_shop"."category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_size_chart_id_fkey" FOREIGN KEY ("size_chart_id") REFERENCES "folie_shop"."size_chart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_default_variant_id_fkey" FOREIGN KEY ("default_variant_id") REFERENCES "folie_shop"."variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product_format" ADD CONSTRAINT "product_format_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "folie_shop"."product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product_colour" ADD CONSTRAINT "product_colour_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "folie_shop"."product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product_colour" ADD CONSTRAINT "product_colour_colour_id_fkey" FOREIGN KEY ("colour_id") REFERENCES "folie_shop"."colour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "folie_shop"."product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_size_id_fkey" FOREIGN KEY ("size_id") REFERENCES "folie_shop"."size"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_colour_id_fkey" FOREIGN KEY ("colour_id") REFERENCES "folie_shop"."colour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_format_id_product_id_fkey" FOREIGN KEY ("format_id", "product_id") REFERENCES "folie_shop"."product_format"("id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."variant_price_change" ADD CONSTRAINT "variant_price_change_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "folie_shop"."variant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Un prix TTC en centimes, jamais négatif ; NULL : pas encore de prix.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_price_non_negative"
  CHECK ("price_cents" IS NULL OR "price_cents" >= 0);

-- Le rang de création, qui entre dans le SKU, part de 1.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_sequence_positive"
  CHECK ("sequence" > 0);

-- La clé de combinaison dit les trois colonnes, ou rien pour une supprimée.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_combination_key_derived"
  CHECK (
    ("status" = 'deleted' AND "combination_key" IS NULL)
    OR ("status" <> 'deleted' AND "combination_key" IS NOT NULL AND "combination_key" =
      COALESCE("size_id", '-') || '/' || COALESCE("colour_id", '-') || '/' || COALESCE("format_id", '-'))
  );

-- L'historique des prix : des centimes positifs ou nuls.
ALTER TABLE "folie_shop"."variant_price_change" ADD CONSTRAINT "variant_price_change_non_negative"
  CHECK ("to_cents" >= 0 AND ("from_cents" IS NULL OR "from_cents" >= 0));

-- L'ordre d'un axe part de 0 ; NULL : retiré de l'axe.
ALTER TABLE "folie_shop"."product_format" ADD CONSTRAINT "product_format_position_non_negative"
  CHECK ("position" IS NULL OR "position" >= 0);
ALTER TABLE "folie_shop"."product_colour" ADD CONSTRAINT "product_colour_position_non_negative"
  CHECK ("position" IS NULL OR "position" >= 0);
