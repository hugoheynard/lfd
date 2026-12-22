-- Retour arrière de 20261227100000_le_telephone_et_le_reglement_du_bon.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Les migrations restent inscrites
-- « appliquées ».
--
-- Il retire les deux colonnes et le CHECK qu'elles portent. Perd le téléphone
-- et le règlement figés depuis la migration : le dossier déjà archivé ne les
-- imprime pas, mais un tableau des retraits retiré après le retour arrière
-- les omettrait. Le jouer avec le retour arrière du code qui les écrit
-- (`production-order-sheet.columns.ts`), sans quoi l'arrêt échoue.

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "production"."production_order"
  DROP COLUMN IF EXISTS "sheet_settlement",
  DROP COLUMN IF EXISTS "sheet_customer_phone";

COMMIT;
