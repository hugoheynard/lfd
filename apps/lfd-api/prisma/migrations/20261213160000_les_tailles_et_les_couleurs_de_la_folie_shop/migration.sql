-- LES TAILLES ET LES COULEURS DE LA FOLIE SHOP — lot C2 du plan
-- documentation/folie-shop/plan-catalogue.md, § 5.1, § 5.2 et § 5.7.
--
-- Trois tables neuves dans le schéma `folie_shop` (posé par C1), et leur
-- statut. Additive : rien d'existant n'est lu, modifié ni resserré. Aucune
-- clé étrangère ne sort du schéma ; la seule déclarée relie une taille à sa
-- grille, à l'intérieur du bloc.
--
-- Aucune ligne n'est détruite par l'application : `status` dit `archived`
-- ou `deleted`, une taille se retire par `retired`. D'où `ON DELETE RESTRICT`.
--
-- L'unicité du nom d'une couleur tient sur `name_key`, le nom français
-- réduit (minuscules, sans accents) que le domaine calcule ; une couleur
-- supprimée y porte `NULL`, et son nom redevient libre. Un index unique
-- ordinaire suffit donc, sans index partiel que Prisma ne saurait décrire.
--
-- ⚠️ Retour arrière : les tables restent en place, vides ou non ; l'ancien
-- code ne les lit pas.

-- CreateEnum
CREATE TYPE "folie_shop"."reference_status" AS ENUM ('active', 'archived', 'deleted');

-- CreateTable
CREATE TABLE "folie_shop"."size_chart" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "status" "folie_shop"."reference_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "size_chart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."size" (
    "id" TEXT NOT NULL,
    "size_chart_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" JSONB,
    "position" INTEGER NOT NULL,
    "retired" BOOLEAN NOT NULL DEFAULT false,
    "measurements" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "size_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folie_shop"."colour" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "name_key" TEXT,
    "hex" TEXT NOT NULL,
    "status" "folie_shop"."reference_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "colour_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "size_size_chart_id_code_key" ON "folie_shop"."size"("size_chart_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "colour_name_key_key" ON "folie_shop"."colour"("name_key");

-- AddForeignKey
ALTER TABLE "folie_shop"."size" ADD CONSTRAINT "size_size_chart_id_fkey" FOREIGN KEY ("size_chart_id") REFERENCES "folie_shop"."size_chart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

