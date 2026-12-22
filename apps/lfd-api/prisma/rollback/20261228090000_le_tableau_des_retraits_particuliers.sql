-- Retour arrière de 20261228090000_le_tableau_des_retraits_particuliers.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- Il retire le format des retraits particuliers et le nombre d'exemplaires du
-- tableau (leurs CHECK partent avec elles). Perd le réglage posé depuis : le
-- dossier revient aux fiches et BL pour toutes les commandes ; un dossier déjà
-- archivé garde le format qu'il a imprimé. Le jouer avec le retour arrière du
-- code qui les lit (`prisma-production-display-settings.reader.ts`,
-- `prisma-dossier-copy-settings.ts`), sans quoi la lecture des réglages échoue.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "production"."production_display_settings"
  DROP CONSTRAINT IF EXISTS "production_display_settings_dossier_public_pickup_layout",
  DROP COLUMN IF EXISTS "dossier_public_pickup_layout";

ALTER TABLE "production"."production_dossier_copy_settings"
  DROP COLUMN IF EXISTS "pickup_table";

COMMIT;
