-- LA LIVRAISON SUR STOCK
-- (documentation/commandes/passation/plan-livraison-du-jour-sur-stock.md, § 4.2, lot D2).
--
-- `orders_shelf_is_dated_pickup` est RÉÉCRIT : une commande sur stock
-- (`supply = 'shelf'`) est datée, et elle est soit un retrait, soit une
-- livraison qui nomme sa vitrine source (`shelf_site_id`, le point de départ
-- des tournées figé à la passation). Sans vitrine, une livraison n'aurait
-- aucun stock où compter sa part.
--
-- ADDITIVE : le CHECK réécrit admet tout ce qu'il admettait — un retrait daté
-- passe comme avant, `planned` et `after_the_fact` ne sont pas jugés. Retiré
-- puis reposé dans la même transaction : la contrainte n'est jamais absente.
--
-- Le nom reste `orders_shelf_is_dated_pickup` : un nom de contrainte est une
-- valeur écrite (CLAUDE.md § 8), et le renommer serait un geste de plus sans
-- règle de plus.
--
-- Retour arrière : `prisma/rollback/20261213140000_la_livraison_sur_stock.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
    DROP CONSTRAINT "orders_shelf_is_dated_pickup",
    ADD CONSTRAINT "orders_shelf_is_dated_pickup" CHECK (
        "supply" <> 'shelf'
        OR (
            "requested_delivery_date" IS NOT NULL
            AND (
                "fulfillment_method" = 'pickup'
                OR ("fulfillment_method" = 'delivery' AND "shelf_site_id" IS NOT NULL)
            )
        )
    );
