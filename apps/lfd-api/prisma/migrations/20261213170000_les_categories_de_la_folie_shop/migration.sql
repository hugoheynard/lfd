-- LES CATÉGORIES DE LA FOLIE SHOP — lot C3 du plan
-- documentation/folie-shop/plan-catalogue.md, § 5.3, § 5.7 et § 5.9.
--
-- Deux tables neuves dans le schéma `folie_shop`. Additive : rien d'existant
-- n'est lu, modifié ni resserré ; l'enum `reference_status` de C2 est
-- réutilisé tel quel. Les deux clés étrangères restent dans le schéma : une
-- catégorie vers son parent, une adresse vers sa catégorie.
--
-- Aucune ligne n'est détruite par l'application : `status` dit `archived` ou
-- `deleted`, d'où `ON DELETE RESTRICT`.
--
-- `category_slug` garde CHAQUE adresse qu'une catégorie a portée, la
-- courante comprise, et ne perd jamais une ligne : sa clé primaire sur `slug`
-- tient qu'une adresse n'est jamais reprise par une autre catégorie, même
-- supprimée. L'espace est celui des catégories ; les produits auront le leur.
--
-- Deux CHECK font refuser à la base ce que l'agrégat refuse :
-- `category_required_axes_known` (un axe hors de size, colour, format) et
-- `category_default_parcel_complete` (un colis à moitié décrit, ou une
-- dimension ou un poids nul ou négatif).
--
-- ⚠️ Retour arrière : les tables restent en place ; l'ancien code ne les lit pas.

-- CreateTable
CREATE TABLE "folie_shop"."category" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "parent_id" TEXT,
    "slug" TEXT NOT NULL,
    "rank" INTEGER NOT NULL DEFAULT 0,
    "required_axes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "requires_composition" BOOLEAN NOT NULL,
    "parcel_length_mm" INTEGER,
    "parcel_width_mm" INTEGER,
    "parcel_height_mm" INTEGER,
    "parcel_weight_grams" INTEGER,
    "seo_title" JSONB,
    "seo_description" JSONB,
    "status" "folie_shop"."reference_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."category_slug" (
    "slug" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,

    CONSTRAINT "category_slug_pkey" PRIMARY KEY ("slug")
);

-- CreateIndex
CREATE INDEX "category_parent_id_idx" ON "folie_shop"."category"("parent_id");

-- CreateIndex
CREATE INDEX "category_slug_category_id_idx" ON "folie_shop"."category_slug"("category_id");

-- AddForeignKey
ALTER TABLE "folie_shop"."category" ADD CONSTRAINT "category_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "folie_shop"."category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."category_slug" ADD CONSTRAINT "category_slug_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "folie_shop"."category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Les axes exigés : un sous-ensemble de la liste fermée du domaine (VARIANT_AXES).
ALTER TABLE "folie_shop"."category" ADD CONSTRAINT "category_required_axes_known"
  CHECK ("required_axes" <@ ARRAY['size', 'colour', 'format']::TEXT[]);

-- Le colis par défaut : les quatre colonnes ensemble et strictement positives, ou aucune.
ALTER TABLE "folie_shop"."category" ADD CONSTRAINT "category_default_parcel_complete"
  CHECK (
    ("parcel_length_mm" IS NULL AND "parcel_width_mm" IS NULL
      AND "parcel_height_mm" IS NULL AND "parcel_weight_grams" IS NULL)
    OR ("parcel_length_mm" > 0 AND "parcel_width_mm" > 0
      AND "parcel_height_mm" > 0 AND "parcel_weight_grams" > 0)
  );
