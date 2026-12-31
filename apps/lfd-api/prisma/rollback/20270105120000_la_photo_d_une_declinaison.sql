-- RETOUR ARRIÈRE de 20270105120000_la_photo_d_une_declinaison
-- (documentation/catalogue/les-declinaisons.md, « Les photos »).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main.
--
-- 🔴 Redéployer d'abord le code d'avant, qui ignore la table.
--
-- 🔴 Perd les photos propres des déclinaisons. La boutique garde celles qu'elle
-- a reçues jusqu'à la prochaine émission de chaque fiche.
SET lock_timeout = '5s';

DROP TABLE "pim"."variant_media";
