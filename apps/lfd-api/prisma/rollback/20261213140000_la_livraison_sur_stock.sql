-- RETOUR ARRIÈRE de 20261213140000_la_livraison_sur_stock. MANUEL.
--
-- Repose `orders_shelf_is_dated_pickup` dans son écriture d'avant : une
-- commande sur stock est un retrait daté. Ne se joue qu'avec le code d'avant
-- ce lot, et seulement quand aucune livraison sur stock n'est en base — le
-- CHECK reposé la refuserait, et la migration échouerait sans rien changer.
-- Une livraison sur stock passée est une commande réelle : l'annuler ou la
-- laisser se règle avec Hugo, jamais par ce script.

SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
    DROP CONSTRAINT "orders_shelf_is_dated_pickup",
    ADD CONSTRAINT "orders_shelf_is_dated_pickup" CHECK (
        "supply" <> 'shelf'
        OR ("fulfillment_method" = 'pickup' AND "requested_delivery_date" IS NOT NULL)
    );

-- Après le retour arrière : la ligne de `_prisma_migrations` reste. La marquer
-- `pnpm --filter lfd-api exec prisma migrate resolve --rolled-back 20261213140000_la_livraison_sur_stock`.
