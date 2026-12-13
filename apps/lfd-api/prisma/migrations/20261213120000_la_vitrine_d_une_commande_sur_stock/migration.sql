-- LA VITRINE D'UNE COMMANDE SUR STOCK
-- (documentation/commandes/passation/plan-livraison-du-jour-sur-stock.md, § 4.2, lot D1).
--
-- Une commande sur stock (`supply = 'shelf'`) nomme la vitrine dont elle tire
-- sa marchandise, indépendamment de son mode d'acheminement : le stock compte
-- sa part à ce point, qu'elle soit retirée ou livrée.
--
-- Additive : nullable, sans défaut, sans clé étrangère (un identifiant opaque,
-- comme `pickupAddress.siteId`), aucune ligne réécrite. Une ligne d'avant la
-- colonne se lit au point de son adresse de retrait.
--
-- Retour arrière : `prisma/rollback/20261213120000_la_vitrine_d_une_commande_sur_stock.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
    ADD COLUMN "shelf_site_id" TEXT;
