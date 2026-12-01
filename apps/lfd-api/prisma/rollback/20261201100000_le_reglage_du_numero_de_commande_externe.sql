-- RETOUR ARRIÈRE de 20261201100000_le_reglage_du_numero_de_commande_externe
-- (documentation/commandes/passation/reference-de-commande-du-client.md, § 7).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- La table est additive : le code d'avant l'ignore. La jouer efface le
-- réglage de chaque société ; le journal garde qui l'avait posé
-- (`company.external_order_number_set`). Les déclencheurs tombent avec la
-- table.

DROP TABLE "public"."company_external_order_number";
