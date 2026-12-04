-- RETOUR ARRIÈRE de 20261203120000_les_pieces_citees_de_la_facture.
--
-- Retire la table des pièces citées et ses deux déclencheurs. Sans perte tant
-- que le rendu relit `invoice_order` (image d'avant B3) : chaque ligne
-- d'`invoice_reference` est une copie d'une ligne d'`invoice_order`. Le geste
-- se décide avec Hugo.

DROP TRIGGER "invoice_reference_from_order" ON "public"."invoice_order";
DROP FUNCTION "public"."invoice_reference_from_order"();
DROP TABLE "public"."invoice_reference";
DROP FUNCTION "public"."invoice_reference_immutable"();
