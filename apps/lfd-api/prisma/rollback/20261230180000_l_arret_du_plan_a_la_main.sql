-- Retour arrière de 20261230180000_l_arret_du_plan_a_la_main.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Le retour arrière est d'abord celui du code seul : le code d'avant ignore la
-- table et arrête le plan tout seul à l'heure limite. À jouer seulement quand
-- plus aucun binaire en service ne lit la table.
--
-- Ce qui est perdu : le choix « à la main » et l'heure du secours. Le plan
-- redevient automatique, au tour suivant (cinq minutes).

BEGIN;

SET LOCAL lock_timeout = '5s';

DROP TABLE "production"."production_plan_arrest_setting";

COMMIT;
