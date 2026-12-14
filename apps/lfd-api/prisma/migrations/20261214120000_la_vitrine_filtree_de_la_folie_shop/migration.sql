-- LA VITRINE FILTRÉE DE LA FOLIE SHOP — lot C8 du plan
-- documentation/folie-shop/plan-catalogue.md, § 6.3.
--
-- Une table neuve dans le schéma `folie_shop`. Additive : rien d'existant
-- n'est lu, modifié ni resserré ; l'enum `product_fit` de C5 est réutilisé.
--
-- `listing_variant` est une PROJECTION, pas un agrégat : une ligne par
-- déclinaison en ligne (produit publié, déclinaison active et pourvue d'un
-- prix), avec les champs que la boutique filtre. Le dépôt du produit la
-- réécrit dans la transaction de chaque enregistrement du produit ; effacer
-- puis récrire les lignes d'un produit ne détruit aucune donnée métier, tout
-- se redérive du produit. Aucune clé étrangère : la table ne garde rien qui
-- ne se reconstruise (`POST /folie-shop/admin/listing/rebuild`).
--
-- La table naît VIDE : aucune donnée n'est semée ici. Les produits déjà en
-- ligne y entrent par la reconstruction, à lancer une fois après le
-- déploiement, ou au prochain geste sur chacun d'eux.
--
-- Les CHECK font refuser à la base ce que la projection ne produit jamais.
-- Sur une colonne nullable, la condition passe par COALESCE : un NULL dit
-- « pas de valeur pour cet axe », jamais « condition inconnue ».
--
-- ⚠️ Retour arrière : la table reste en place ; l'ancien code ne la lit pas.

-- CreateTable
CREATE TABLE "folie_shop"."listing_variant" (
    "variant_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "size_id" TEXT,
    "colour_id" TEXT,
    "format_label" TEXT,
    "fit" "folie_shop"."product_fit",
    "main_fibre" TEXT,
    "price_cents" INTEGER NOT NULL,

    CONSTRAINT "listing_variant_pkey" PRIMARY KEY ("variant_id"),
    CONSTRAINT "listing_variant_price_not_negative" CHECK ("price_cents" >= 0),
    CONSTRAINT "listing_variant_sku_filled" CHECK (length("sku") > 0),
    CONSTRAINT "listing_variant_format_label_filled" CHECK (COALESCE(length("format_label"), 1) > 0),
    CONSTRAINT "listing_variant_main_fibre_filled" CHECK (COALESCE(length("main_fibre"), 1) > 0)
);

-- CreateIndex
CREATE INDEX "listing_variant_product_id_idx" ON "folie_shop"."listing_variant"("product_id");

-- CreateIndex
CREATE INDEX "listing_variant_category_id_idx" ON "folie_shop"."listing_variant"("category_id");
