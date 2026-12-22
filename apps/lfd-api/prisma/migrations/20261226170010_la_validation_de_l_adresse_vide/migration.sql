-- Valide `users_email_absent_shape` posé NOT VALID par la migration
-- précédente. Si des lignes le violent déjà, le CHECK est retiré plutôt que
-- laissé NOT VALID : il refuserait alors toute écriture sur ces lignes, même
-- sans toucher à l'adresse, avec un message que le personnel ne lit pas. Le
-- NOTICE dit combien de lignes examiner.

SET lock_timeout = '5s';

DO $$
DECLARE
  violations BIGINT;
BEGIN
  SELECT count(*) INTO violations
    FROM "public"."users"
   WHERE NOT ("email" <> '' OR "auth0_sub" IS NOT NULL OR "counter_registered_at" IS NOT NULL);
  IF violations = 0 THEN
    ALTER TABLE "public"."users" VALIDATE CONSTRAINT "users_email_absent_shape";
  ELSE
    ALTER TABLE "public"."users" DROP CONSTRAINT "users_email_absent_shape";
    RAISE NOTICE 'users_email_absent_shape non posé : % ligne(s) ont une adresse vide sans connexion ni fiche de comptoir. À examiner, puis poser le CHECK par une migration.', violations;
  END IF;
END;
$$;
