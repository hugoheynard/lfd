-- L'ÉTAT « RIEN À RÉGLER » D'UN BON (lot Z1)
-- (documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md, § 2.1).
--
-- Un bon au compte à montant facturable nul reçoit, à l'émission de sa
-- facture, une ligne `order_collection` à l'état `nothing_due` : TERMINAL,
-- jamais mise en lot, jamais réglée.
--
-- SEULE dans sa migration : une valeur ajoutée à une énumération ne
-- s'emploie pas dans la transaction qui l'ajoute. Le CHECK du montant qui la
-- nomme est reposé par la migration suivante
-- (`20261205150200_le_montant_d_un_bon_rien_a_regler`).
--
-- ADDITIVE : aucune ligne ne la porte. Retour arrière :
-- `prisma/rollback/20261205150100_l_encaissement_rien_a_regler.sql`.

ALTER TYPE "public"."OrderCollectionState" ADD VALUE IF NOT EXISTS 'nothing_due';
