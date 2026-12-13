-- COLIS, CODES-BARRES ET RÉFÉRENCES DE LA FOLIE SHOP — lot C4 (seconde moitié)
-- du plan documentation/folie-shop/plan-catalogue.md, § 5.4, § 5.5, § 5.6.
--
-- Additive, sauf un resserrement en fin de fichier : dix colonnes nullables
-- sur deux tables du schéma `folie_shop`, une clé unique et des CHECK qui ne
-- visent que ces colonnes neuves. Les
-- lignes existantes les reçoivent à NULL, ce que chaque CHECK accepte.
--
-- Le colis d'une déclinaison : quatre colonnes ensemble ou aucune, comme le
-- colis par défaut de la catégorie (`category_default_parcel_complete`). NULL :
-- la déclinaison reprend celui de sa catégorie.
--
-- Le code-barres est rangé TEL QUE SAISI (`gtin`) ; un UPC-A et l'EAN-13 qui
-- le complète d'un zéro désignent le même article. L'unicité dans tout le
-- catalogue, parmi les déclinaisons non supprimées, tient donc par une
-- COLONNE DÉRIVÉE `gtin_key` — le GTIN complété à 14 chiffres, NULL une fois
-- la déclinaison supprimée — et une clé unique ordinaire : la suppression
-- libère le code. Même forme que `combination_key`, et pour la même raison :
-- un index partiel (`WHERE status <> 'deleted'`) sur une expression `lpad`
-- n'est pas décrit par Prisma et deviendrait un écart admis de plus. Le CHECK
-- `variant_gtin_key_derived` interdit à la colonne de mentir.
--
-- Un CHECK est satisfait quand il vaut NULL : chaque comparaison sur une
-- colonne nullable passe par `COALESCE(…, FALSE)`, sans quoi un colis à
-- moitié décrit (`NULL > 0`) ou un fournisseur sans référence passeraient.
--
-- Ce que la base ne dit pas : la clé de contrôle GS1 du code (l'agrégat la
-- vérifie, `Gtin.of`) ; la base tient la forme, des chiffres en 8, 12, 13 ou
-- 14.
--
-- ⚠️ Retour arrière : les colonnes restent en place ; l'ancien code ne les lit pas.

-- AlterTable
ALTER TABLE "folie_shop"."product" ADD COLUMN     "production_reference" TEXT,
ADD COLUMN     "workshop" TEXT;

-- AlterTable
ALTER TABLE "folie_shop"."variant" ADD COLUMN     "gtin" TEXT,
ADD COLUMN     "gtin_key" TEXT,
ADD COLUMN     "parcel_height_mm" INTEGER,
ADD COLUMN     "parcel_length_mm" INTEGER,
ADD COLUMN     "parcel_weight_grams" INTEGER,
ADD COLUMN     "parcel_width_mm" INTEGER,
ADD COLUMN     "supplier_name" TEXT,
ADD COLUMN     "supplier_reference" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "variant_gtin_key_key" ON "folie_shop"."variant"("gtin_key");


-- Le colis d'une déclinaison : décrit en entier, en entiers strictement positifs, ou absent.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_parcel_complete"
  CHECK (
    ("parcel_length_mm" IS NULL AND "parcel_width_mm" IS NULL
      AND "parcel_height_mm" IS NULL AND "parcel_weight_grams" IS NULL)
    OR (COALESCE("parcel_length_mm" > 0 AND "parcel_width_mm" > 0
      AND "parcel_height_mm" > 0 AND "parcel_weight_grams" > 0, FALSE))
  );

-- Un GTIN : 8, 12, 13 ou 14 chiffres.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_gtin_digits"
  CHECK ("gtin" IS NULL OR "gtin" ~ '^([0-9]{8}|[0-9]{12,14})$');

-- La clé du GTIN dit le code complété à 14 chiffres, ou rien pour une supprimée.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_gtin_key_derived"
  CHECK (
    ("status" = 'deleted' AND "gtin_key" IS NULL)
    OR ("status" <> 'deleted' AND "gtin_key" IS NOT DISTINCT FROM lpad("gtin", 14, '0'))
  );

-- Le fournisseur et sa référence vont ensemble, jamais vides.
ALTER TABLE "folie_shop"."variant" ADD CONSTRAINT "variant_supplier_reference_complete"
  CHECK (
    ("supplier_name" IS NULL AND "supplier_reference" IS NULL)
    OR (COALESCE(btrim("supplier_name") <> '' AND btrim("supplier_reference") <> '', FALSE))
  );

-- La référence de modèle n'est jamais vide ; un atelier ne va pas sans elle.
ALTER TABLE "folie_shop"."product" ADD CONSTRAINT "product_production_reference_filled"
  CHECK (
    ("production_reference" IS NULL AND "workshop" IS NULL)
    OR (COALESCE(btrim("production_reference") <> '', FALSE)
      AND ("workshop" IS NULL OR btrim("workshop") <> ''))
  );

-- Resserrement du colis par défaut de la catégorie : sa forme d'origine
-- (`x > 0 AND …` sans COALESCE) laissait passer un colis à moitié décrit,
-- un NULL rendant le CHECK NULL donc satisfait. Même forme que
-- `variant_parcel_complete`. Vérifié le 2026-12-13 sur la base de dev :
-- aucune ligne ne la viole. Une ligne qui la violerait ferait échouer la
-- migration entière, et rien ne serait appliqué.
ALTER TABLE "folie_shop"."category" DROP CONSTRAINT "category_default_parcel_complete";
ALTER TABLE "folie_shop"."category" ADD CONSTRAINT "category_default_parcel_complete"
  CHECK (
    ("parcel_length_mm" IS NULL AND "parcel_width_mm" IS NULL
      AND "parcel_height_mm" IS NULL AND "parcel_weight_grams" IS NULL)
    OR (COALESCE("parcel_length_mm" > 0 AND "parcel_width_mm" > 0
      AND "parcel_height_mm" > 0 AND "parcel_weight_grams" > 0, FALSE))
  );
