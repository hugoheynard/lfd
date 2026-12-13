-- L'ADRESSE ET LA PUBLICATION DES PRODUITS DE LA FOLIE SHOP — lot C6 du plan
-- documentation/folie-shop/plan-catalogue.md, § 5.6, § 5.7 et § 5.9.
--
-- Additive : trois colonnes NULLABLES sur `product` (l'adresse courante, le
-- titre et la description pour les moteurs de recherche) et une table neuve,
-- `product_slug`. Rien d'existant n'est resserré : les produits déjà écrits
-- sont des brouillons ou des archivés (aucun geste ne menait encore à
-- `published`), et le CHECK ajouté ne vise que les produits en ligne.
--
-- `product_slug` garde CHAQUE adresse qu'un produit a portée, la courante
-- comprise, et ne perd jamais une ligne : sa clé primaire sur `slug` tient
-- qu'une adresse n'est jamais reprise par un autre produit, même supprimé.
-- L'espace est celui des produits, distinct de `category_slug` : une
-- catégorie et un produit peuvent porter la même adresse, la boutique les
-- route sous des chemins différents. La clé étrangère reste dans le schéma.
--
-- Trois CHECK font refuser à la base ce que l'agrégat refuse :
-- `product_published_has_slug` (un produit en ligne sans adresse),
-- `product_slug_shape` et `product_current_slug_shape` (une adresse, rangée ou
-- courante, hors de la forme du value object `Slug`).
--
-- « L'adresse courante figure dans `product_slug` et pointe ce produit » est
-- tenu par le DÉPÔT, pas par la base : `PrismaProductRepository.save` écrit
-- la ligne du produit puis ajoute ses adresses, et il est appelé dans
-- l'unité de travail du geste (`changeProduct` et le brouillon passent par
-- `UnitOfWork.run`) : la ligne, ses adresses et le fait partent ensemble ou
-- pas du tout. Pas de clé étrangère composite différée : Prisma ne sait pas
-- la décrire.
--
-- ⚠️ Retour arrière : les colonnes et la table restent en place ; l'ancien
-- code ne les lit pas. Un produit `published` reste lisible par lui comme
-- un statut connu de l'enum.

-- AlterTable
ALTER TABLE "folie_shop"."product" ADD COLUMN     "seo_description" JSONB,
ADD COLUMN     "seo_title" JSONB,
ADD COLUMN     "slug" TEXT;

-- CreateTable
CREATE TABLE "folie_shop"."product_slug" (
    "slug" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,

    CONSTRAINT "product_slug_pkey" PRIMARY KEY ("slug")
);

-- CreateIndex
CREATE INDEX "product_slug_product_id_idx" ON "folie_shop"."product_slug"("product_id");

-- AddForeignKey
ALTER TABLE "folie_shop"."product_slug" ADD CONSTRAINT "product_slug_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "folie_shop"."product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Un produit en ligne a une adresse : la règle de publication l'exige (§ 5.6).
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_published_has_slug"
  CHECK ("status" <> 'published' OR "slug" IS NOT NULL);

-- La forme d'une adresse (`Slug`) : minuscules, chiffres et tirets, sans
-- tiret en tête ni en fin, 80 caractères au plus.
ALTER TABLE "folie_shop"."product_slug" ADD CONSTRAINT "product_slug_shape"
  CHECK (char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$');

-- L'adresse courante : aucune, ou la même forme que celles rangées.
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_current_slug_shape"
  CHECK ("slug" IS NULL OR (char_length("slug") <= 80 AND "slug" ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'));
