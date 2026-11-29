-- LES ARRÊTS CONSTATÉS APRÈS COUP — lot P4 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 13.2
-- (R2), § 18 (B2) et § 19 (« P4, précisé »).
--
-- « Constater l'arrêt » écrit sa trace dans `accounting_adjustment`, une
-- ligne par geste, avec l'issue constatée : la remise à la porte
-- (`stop_handed_over`), la commande déjà retirée au comptoir
-- (`stop_already_handed_over`), la marchandise rapportée au dépôt
-- (`stop_brought_back`), ou la commande annulée au commerce
-- (`stop_order_cancelled`). Le CHECK des gestes admis les refuse aujourd'hui.
--
-- ADDITIVE : le CHECK s'élargit — il admet tout ce qu'il admettait, et quatre
-- valeurs de plus. Aucune ligne existante ne change ; la liste des motifs ne
-- bouge pas. Une seule transaction : la contrainte n'est jamais absente.
--
-- Retour arrière : remettre le CHECK à `('handover_recorded')`, une fois les
-- lignes des quatre gestes neufs absentes (la table est en ajout seulement :
-- un retour arrière avec des arrêts déjà constatés refuserait).

ALTER TABLE "public"."accounting_adjustment"
    DROP CONSTRAINT "accounting_adjustment_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_gesture_known" CHECK ("gesture" IN (
        'handover_recorded',
        'stop_handed_over',
        'stop_already_handed_over',
        'stop_brought_back',
        'stop_order_cancelled'
    ));
