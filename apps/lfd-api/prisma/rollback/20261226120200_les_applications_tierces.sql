-- Retour arrière de 20261226120200_les_applications_tierces.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Ne se joue que si la table est vide : une commande garde l'id d'une
-- application, et la liste réglée à l'écran serait perdue.

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."third_party_apps") THEN
    RAISE EXCEPTION 'Retour arrière refusé : la liste des applications tierces n''est pas vide.';
  END IF;
END;
$$;

DROP INDEX IF EXISTS "public"."third_party_apps_name_normalized_key";
DROP TABLE IF EXISTS "public"."third_party_apps";

COMMIT;
