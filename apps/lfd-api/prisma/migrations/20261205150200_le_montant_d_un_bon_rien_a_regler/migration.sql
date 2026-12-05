-- LE MONTANT D'UN BON « RIEN À RÉGLER » (lot Z1)
-- (documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md, § 2.1).
--
-- `order_collection_amount` refusait tout montant nul. Il admet désormais
-- `amount_cents = 0` pour l'état `nothing_due`, et pour lui seul : toute
-- autre ligne reste strictement positive, et une ligne `nothing_due` porte
-- exactement 0.
--
-- Retirée et reposée sous le même nom, dans la transaction de la migration :
-- aucun instant sans garde. Elle est plus large que l'ancienne, toutes les
-- lignes existantes la satisfont.
--
-- Retour arrière : `prisma/rollback/20261205150200_le_montant_d_un_bon_rien_a_regler.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."order_collection" DROP CONSTRAINT "order_collection_amount";

ALTER TABLE "public"."order_collection"
  ADD CONSTRAINT "order_collection_amount" CHECK (
    ("state" = 'nothing_due' AND "amount_cents" = 0)
    OR ("state" <> 'nothing_due' AND "amount_cents" > 0)
  );
