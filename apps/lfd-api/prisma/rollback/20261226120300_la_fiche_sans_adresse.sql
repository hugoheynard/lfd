-- Retour arrière de 20261226120300_la_fiche_sans_adresse.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Ne se joue que si aucune fiche n'est sans adresse : sans
-- `counter_registered_at`, une fiche vide ne se distinguerait plus d'une
-- donnée abîmée.

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."users" WHERE "email" = '') THEN
    RAISE EXCEPTION 'Retour arrière refusé : des fiches sont sans adresse.';
  END IF;
END;
$$;

ALTER TABLE "public"."users" DROP CONSTRAINT IF EXISTS "users_email_absent_shape";
ALTER TABLE "public"."users" DROP COLUMN IF EXISTS "counter_registered_at";

COMMIT;
