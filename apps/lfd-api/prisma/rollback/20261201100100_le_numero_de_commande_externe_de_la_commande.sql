-- RETOUR ARRIÈRE de 20261201100100_le_numero_de_commande_externe_de_la_commande
-- (documentation/commandes/passation/reference-de-commande-du-client.md, § 7).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- À jouer tant que la colonne vaut NULL partout : elle porte sinon la
-- référence que le client a donnée, et la retirer l'efface de ses papiers à
-- venir. La facture du mois ne la lit pas avant la facture (§ 5).

ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_external_order_number_shape";
ALTER TABLE "public"."orders" DROP COLUMN "external_order_number";
