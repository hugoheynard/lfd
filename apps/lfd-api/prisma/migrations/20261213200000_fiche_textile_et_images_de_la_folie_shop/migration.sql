-- FICHE TEXTILE, COUPE ET IMAGES DE LA FOLIE SHOP — lot C5 du plan
-- documentation/folie-shop/plan-catalogue.md, § 5.4, § 5.5, § 5.8.
--
-- Additive : un type énuméré, neuf colonnes nullables sur `product` (et une
-- liste qui vaut vide par défaut), une table neuve `product_media`, et des
-- CHECK qui ne visent que ces colonnes neuves. Les produits existants les
-- reçoivent à NULL ou vides, ce que chaque CHECK accepte.
--
-- La composition est un `jsonb` (`[{ fibre, percent }]`) : la liste des fibres,
-- la somme à 100 et l'unicité d'une fibre sont tenues par l'agrégat
-- (`Composition.of`), qui la relit à chaque chargement. La base tient la forme
-- d'un tableau. Les symboles d'entretien, eux, sont une liste fermée par la
-- norme : la base les connaît (`product_care_instructions_known`) ; en ajouter
-- un est un CHECK élargi, donc une migration additive.
--
-- Les pays de la traçabilité sont des codes ISO 3166-1 alpha-2 : la base tient
-- la forme (deux majuscules), l'agrégat tient la liste des codes attribués.
--
-- Les images d'un produit vivent dans la médiathèque ; le produit range leur
-- URL (leur identité) dans `product_media`, une ligne par place dans une
-- galerie. Les lignes d'un produit se réécrivent quand ses galeries changent :
-- ce sont des rattachements, pas un agrégat (le pendant de `pim.product_media`).
-- L'index sur `url` sert la question de la médiathèque, « qui affiche cette
-- image ? ».
--
-- Un CHECK est satisfait quand il vaut NULL : chaque comparaison sur une
-- colonne nullable passe par `COALESCE(…, FALSE)`.
--
-- ⚠️ Retour arrière : les colonnes et la table restent en place ; l'ancien code
-- ne les lit pas.
-- CreateEnum
CREATE TYPE "folie_shop"."product_fit" AS ENUM ('fitted', 'regular', 'relaxed', 'oversized');

-- AlterTable
ALTER TABLE "folie_shop"."product" ADD COLUMN     "care_instructions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "composition" JSONB,
ADD COLUMN     "dyeing_country" TEXT,
ADD COLUMN     "fit" "folie_shop"."product_fit",
ADD COLUMN     "making_country" TEXT,
ADD COLUMN     "model_height_cm" INTEGER,
ADD COLUMN     "model_size_id" TEXT,
ADD COLUMN     "recycled_percent" INTEGER,
ADD COLUMN     "weaving_country" TEXT;

-- CreateTable
CREATE TABLE "folie_shop"."product_media" (
    "id" BIGSERIAL NOT NULL,
    "product_id" TEXT NOT NULL,
    "colour_id" TEXT,
    "url" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "product_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_media_url_idx" ON "folie_shop"."product_media"("url");

-- CreateIndex
CREATE INDEX "product_media_colour_id_idx" ON "folie_shop"."product_media"("colour_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_media_product_id_colour_id_position_key" ON "folie_shop"."product_media"("product_id", "colour_id", "position");

-- AddForeignKey
ALTER TABLE "folie_shop"."product_media" ADD CONSTRAINT "product_media_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "folie_shop"."product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product_media" ADD CONSTRAINT "product_media_colour_id_fkey" FOREIGN KEY ("colour_id") REFERENCES "folie_shop"."colour"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_model_size_id_fkey" FOREIGN KEY ("model_size_id") REFERENCES "folie_shop"."size"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Les symboles d'entretien : ceux de la liste du domaine (`CARE_SYMBOLS`), et
-- jamais NULL (une liste vide dit « rien de dit »).
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_care_instructions_known"
  CHECK (
    "care_instructions" IS NOT NULL
    AND "care_instructions" <@ ARRAY[
      'wash_30', 'wash_40', 'wash_60', 'hand_wash', 'do_not_wash',
      'bleach_allowed', 'non_chlorine_bleach', 'do_not_bleach',
      'tumble_dry_low', 'tumble_dry_normal', 'do_not_tumble_dry',
      'iron_low', 'iron_medium', 'iron_high', 'do_not_iron',
      'dry_clean', 'do_not_dry_clean'
    ]::TEXT[]
  );

-- La composition est un tableau.
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_composition_array"
  CHECK ("composition" IS NULL OR COALESCE(jsonb_typeof("composition") = 'array', FALSE));

-- La traçabilité : des codes de pays en deux majuscules, une part recyclée de 0 à 100.
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_traceability_shape"
  CHECK (
    ("weaving_country" IS NULL OR COALESCE("weaving_country" ~ '^[A-Z]{2}$', FALSE))
    AND ("dyeing_country" IS NULL OR COALESCE("dyeing_country" ~ '^[A-Z]{2}$', FALSE))
    AND ("making_country" IS NULL OR COALESCE("making_country" ~ '^[A-Z]{2}$', FALSE))
    AND ("recycled_percent" IS NULL
      OR COALESCE("recycled_percent" BETWEEN 0 AND 100, FALSE))
  );

-- Le mannequin : une taille ET une hauteur de 100 à 230 cm, ou rien.
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_model_wearing_complete"
  CHECK (
    ("model_size_id" IS NULL AND "model_height_cm" IS NULL)
    OR ("model_size_id" IS NOT NULL
      AND COALESCE("model_height_cm" BETWEEN 100 AND 230, FALSE))
  );

-- Une place dans une galerie : une adresse non vide, un rang positif ou nul.
ALTER TABLE "folie_shop"."product_media" ADD CONSTRAINT "product_media_shape"
  CHECK ("url" <> '' AND "position" >= 0);
