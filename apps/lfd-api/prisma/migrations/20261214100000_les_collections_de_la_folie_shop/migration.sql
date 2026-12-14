-- LES COLLECTIONS DE LA FOLIE SHOP — lot C7 du plan
-- documentation/folie-shop/plan-catalogue.md, § 5.7, § 5.9 et § 5.11.
--
-- Trois tables neuves dans le schéma `folie_shop`. Additive : rien d'existant
-- n'est lu, modifié ni resserré ; l'enum `reference_status` de C2 est
-- réutilisé tel quel. Les clés étrangères restent dans le schéma : une
-- adresse vers sa collection, un rang vers sa collection et son produit.
--
-- Aucune collection n'est détruite par l'application : `status` dit
-- `archived` ou `deleted`, d'où `ON DELETE RESTRICT`. `collection_product`
-- n'est pas un agrégat : c'est l'ordre des produits d'une collection, que le
-- dépôt réécrit en entier à chaque enregistrement (comme `product_media`).
--
-- `collection_slug` garde CHAQUE adresse qu'une collection a portée, la
-- courante comprise, et ne perd jamais une ligne : sa clé primaire sur `slug`
-- tient qu'une adresse n'est jamais reprise par une autre collection, même
-- supprimée. L'espace est celui des collections, distinct des catégories et
-- des produits.
--
-- Les CHECK font refuser à la base ce que l'agrégat refuse. Sur une colonne
-- nullable, la condition passe par COALESCE : un NULL dit « bord ouvert » ou
-- « pas de couverture », jamais « condition inconnue ».
--
-- ⚠️ Retour arrière : les tables restent en place ; l'ancien code ne les lit pas.

-- CreateTable
CREATE TABLE "folie_shop"."collection" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "slug" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "cover_url" TEXT,
    "seo_title" JSONB,
    "seo_description" JSONB,
    "status" "folie_shop"."reference_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "collection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."collection_slug" (
    "slug" TEXT NOT NULL,
    "collection_id" TEXT NOT NULL,

    CONSTRAINT "collection_slug_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "folie_shop"."collection_product" (
    "collection_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "collection_product_pkey" PRIMARY KEY ("collection_id","product_id")
);

-- CreateIndex
CREATE INDEX "collection_cover_url_idx" ON "folie_shop"."collection"("cover_url");

-- CreateIndex
CREATE INDEX "collection_slug_collection_id_idx" ON "folie_shop"."collection_slug"("collection_id");

-- CreateIndex
CREATE INDEX "collection_product_product_id_idx" ON "folie_shop"."collection_product"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "collection_product_collection_id_position_key" ON "folie_shop"."collection_product"("collection_id", "position");

-- AddForeignKey
ALTER TABLE "folie_shop"."collection_slug" ADD CONSTRAINT "collection_slug_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "folie_shop"."collection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."collection_product" ADD CONSTRAINT "collection_product_collection_id_fkey" FOREIGN KEY ("collection_id") REFERENCES "folie_shop"."collection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."collection_product" ADD CONSTRAINT "collection_product_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "folie_shop"."product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- La fenêtre d'affichage : la fin vient strictement après le début, quand les deux sont donnés.
ALTER TABLE "folie_shop"."collection" ADD CONSTRAINT "collection_schedule_ordered"
  CHECK (COALESCE("ends_at" > "starts_at", TRUE));

-- La couverture : aucune, ou une adresse non vide.
ALTER TABLE "folie_shop"."collection" ADD CONSTRAINT "collection_cover_filled"
  CHECK (COALESCE(btrim("cover_url") <> '', TRUE));

-- La forme d'une adresse (`Slug`) : minuscules, chiffres et tirets, sans
-- tiret en tête ni en fin, 80 caractères au plus.
ALTER TABLE "folie_shop"."collection_slug" ADD CONSTRAINT "collection_slug_shape"
  CHECK (char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$');

ALTER TABLE "folie_shop"."collection" ADD CONSTRAINT "collection_current_slug_shape"
  CHECK (char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$');

-- Une place commence à 0 (en tête).
ALTER TABLE "folie_shop"."collection_product" ADD CONSTRAINT "collection_product_position_non_negative"
  CHECK ("position" >= 0);
