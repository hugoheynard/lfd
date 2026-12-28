-- RETOUR ARRIÈRE de 20270104090000_la_procedure_simplifiee
-- (documentation/comptabilite/prelevement/procedure-simplifiee.md).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- 🔴 Redéployer d'abord le code d'avant : le client Prisma de cette version lit la
-- colonne, et toute lecture des réglages échouerait sans elle.
--
-- La colonne est additive : le code d'avant l'ignore. La retirer ramène toutes
-- les sociétés à la procédure complète ; les lots, eux, ne changent pas. Le
-- journal garde qui avait basculé (`legal_entity.simplified_collection_enabled`).
SET lock_timeout = '5s';

ALTER TABLE "public"."entity_collection_settings" DROP COLUMN "procedure_mode";
