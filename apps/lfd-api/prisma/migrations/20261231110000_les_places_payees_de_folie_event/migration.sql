-- LES PLACES PAYÉES DE FOLIE EVENT — lot E4.2
-- documentation/folie-event/plan-e4.md, § 5.5 et § 8.
--
-- Le rang de l'échelle de prix se lit sur le compteur verrouillé du tarif,
-- toutes séances confondues :
-- - `sold` : les places payées, qui ne bougent qu'au paiement ;
-- - `high_water` : le plus grand `sold` jamais atteint. Le palier est un
--   cliquet : il ne redescend pas quand une place payée revient.
-- `0 <= sold <= taken` (une place payée est une place prise) et
-- `high_water >= sold`.
--
-- ⚠️ Additive : deux colonnes à zéro, qu'aucune ligne existante ne viole
-- (rien n'a encore été payé). Au retour arrière, elles restent à zéro.

ALTER TABLE "folie_event"."ticket_type_stock"
  ADD COLUMN "sold" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "high_water" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "folie_event"."ticket_type_stock"
  ADD CONSTRAINT "ticket_type_stock_sold_within" CHECK ("sold" >= 0 AND "sold" <= "taken" AND "high_water" >= "sold");
