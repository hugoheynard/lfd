-- RETOUR ARRIÈRE de 20261201100300_la_reference_du_client_au_fournil
-- (documentation/commandes/passation/reference-de-commande-du-client.md, § 7).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- À jouer tant que la colonne vaut NULL partout, ou en acceptant que les
-- journées déjà arrêtées perdent la référence de leurs feuilles : le
-- binaire d'avant l'ignore, et elle n'est qu'une copie de la commande.

ALTER TABLE "production"."production_order" DROP COLUMN "external_order_number";
