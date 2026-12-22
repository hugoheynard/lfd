-- ───────────────────────────────────────────────────────────────────────────
-- LA VALIDATION DE LA FICHE SANS ADRESSE — le CHECK `users_email_absent_shape`,
-- posé `NOT VALID` par 20261226120300, est validé ici, dans un dossier à part
-- (un dossier est une transaction : le parcours n'y tient pas le verrou
-- exclusif de l'`ADD CONSTRAINT`).
--
-- Validé seulement si aucune fiche existante ne le viole. Sinon il est
-- retiré : non validé, il refuserait toute écriture sur ces fiches, même sans
-- toucher à l'adresse, avec un message Postgres que le personnel ne lit pas.
--
-- Retour arrière : celui de 20261226120300.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

DO $$
DECLARE
  violations BIGINT;
BEGIN
  SELECT count(*) INTO violations
    FROM "public"."users"
   WHERE NOT ("email" <> '' OR ("auth0_sub" IS NULL AND "counter_registered_at" IS NOT NULL));
  IF violations = 0 THEN
    ALTER TABLE "public"."users" VALIDATE CONSTRAINT "users_email_absent_shape";
  ELSE
    -- Non validé, le CHECK refuserait toute écriture sur ces fiches, même sans
    -- toucher à l'adresse, avec un message Postgres que le personnel ne lit
    -- pas : il est retiré, et la fiche sans adresse reste refusée par le code.
    ALTER TABLE "public"."users" DROP CONSTRAINT "users_email_absent_shape";
    RAISE NOTICE 'users_email_absent_shape non posé : % fiche(s) existante(s) ont une adresse vide hors du comptoir. À examiner, puis poser le CHECK par une migration.', violations;
  END IF;
END;
$$;
