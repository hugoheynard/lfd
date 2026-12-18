-- Retour arrière de 20261226170000_l_adresse_vide_d_un_compte_connecte (et de
-- sa validation 20261226170010).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- Il remet le CHECK plus étroit, qui refuse l'adresse vide d'un compte
-- connecté : il ne se joue que si aucun compte connecté n'est sans adresse,
-- sinon l'inscription sans adresse dans le jeton échouerait de nouveau.
-- Même ainsi, il rétablit le refus : ne le jouer qu'avec le retour arrière du
-- code qui crée un compte sans adresse (`customer-principal.resolver.ts`).
-- Pour tout défaire, le jouer AVANT celui de 20261226120300.

BEGIN;

SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."users" WHERE "email" = '' AND "auth0_sub" IS NOT NULL) THEN
    RAISE EXCEPTION 'Retour arrière refusé : des comptes connectés sont sans adresse.';
  END IF;
END;
$$;

ALTER TABLE "public"."users" DROP CONSTRAINT IF EXISTS "users_email_absent_shape";
ALTER TABLE "public"."users"
  ADD CONSTRAINT "users_email_absent_shape" CHECK (
    "email" <> ''
    OR ("auth0_sub" IS NULL AND "counter_registered_at" IS NOT NULL)
  ) NOT VALID;
-- La validation ne prend qu'un verrou qui laisse passer les écritures.
ALTER TABLE "public"."users" VALIDATE CONSTRAINT "users_email_absent_shape";

COMMIT;
