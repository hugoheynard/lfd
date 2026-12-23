-- Retour arrière de 20261228140000_la_vente_passee_enregistree_a_la_main.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- 🔴 Dès qu'UNE vente a été enregistrée à la main, NE PAS le jouer : la colonne
-- est la seule trace, sur la vente, de qui l'a fait. Il s'arrête de lui-même.
-- Retirer le code suffit : la colonne facultative ne gêne personne.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."retail_sale" WHERE "recorded_by_staff_id" IS NOT NULL) THEN
    RAISE EXCEPTION 'des ventes ont été enregistrées à la main : garder la colonne';
  END IF;
END $$;

ALTER TABLE "public"."retail_sale" DROP CONSTRAINT "retail_sale_recorded_by_staff_id";
ALTER TABLE "public"."retail_sale" DROP COLUMN "recorded_by_staff_id";

COMMIT;
