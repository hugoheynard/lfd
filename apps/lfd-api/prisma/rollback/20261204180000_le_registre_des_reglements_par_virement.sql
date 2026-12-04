-- RETOUR ARRIÈRE de 20261204180000_le_registre_des_reglements_par_virement. MANUEL.
--
-- Retire le registre des règlements par virement, son déclencheur
-- d'immuabilité et les deux déclencheurs de transition posés sur `order_collection`.
-- Le registre se reconstruit des bons (la recopie de la migration est
-- rejouable) : rien n'est perdu tant que les bons ne bougent pas, mais une
-- table retirée en production est une suppression. Le geste se décide avec
-- Hugo, et seulement pour revenir à une image qui ne lit pas le registre.

DROP TRIGGER "order_collection_settles_invoice" ON "public"."order_collection";
DROP TRIGGER "order_collection_settles_invoice_on_insert" ON "public"."order_collection";
DROP FUNCTION "public"."invoice_transfer_settlement_from_order"();
DROP TABLE "public"."invoice_transfer_settlement";
DROP FUNCTION "public"."invoice_transfer_settlement_immutable"();
