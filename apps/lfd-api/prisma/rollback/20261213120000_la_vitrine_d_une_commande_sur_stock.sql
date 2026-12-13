-- RETOUR ARRIÈRE de 20261213120000_la_vitrine_d_une_commande_sur_stock. MANUEL.
--
-- Retire la vitrine d'une commande sur stock. Ne se joue qu'avec le code
-- d'avant ce lot, qui n'écrit ni ne lit la colonne. Tant qu'aucune livraison
-- sur stock n'existe, rien ne se perd : un retrait sur stock se relit au point
-- de son adresse de retrait.

ALTER TABLE "public"."orders" DROP COLUMN "shelf_site_id";

-- Après le retour arrière : la ligne de `_prisma_migrations` reste. La marquer
-- `pnpm --filter lfd-api exec prisma migrate resolve --rolled-back 20261213120000_la_vitrine_d_une_commande_sur_stock`,
-- sinon Prisma croit la colonne présente.
