-- Retour arrière de 20261228100000_les_consignes_de_l_adresse_au_dossier.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- Il retire les consignes figées au bon (et le CHECK de la procédure) et le
-- réglage « imprimer la procédure ». Perd les consignes figées depuis la
-- migration : un dossier déjà archivé les garde, un dossier retiré après le
-- retour arrière ne les imprime plus. Le jouer avec le retour arrière du code
-- qui les lit et les écrit (`production-order-sheet.columns.ts`,
-- `prisma-production-display-settings.reader.ts`), sans quoi l'arrêt et la
-- lecture des réglages échouent.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "production"."production_order"
  DROP COLUMN IF EXISTS "sheet_delivery_procedure",
  DROP COLUMN IF EXISTS "sheet_address_note";

ALTER TABLE "production"."production_display_settings"
  DROP COLUMN IF EXISTS "dossier_delivery_procedure";

COMMIT;
