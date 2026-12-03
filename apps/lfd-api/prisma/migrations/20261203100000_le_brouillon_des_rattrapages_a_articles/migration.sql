-- LE BROUILLON DES RATTRAPAGES À ARTICLES — doc d'état
-- documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md.
--
-- « Corriger le livré » et « Des articles en plus » ont un brouillon, comme
-- « Un article remplacé » : la saisie en cours, rangée au serveur et partagée
-- par l'équipe. La table sert telle quelle — un brouillon OUVERT par commande
-- et par geste (`accounting_adjustment_draft_open_unique`, sur
-- `(order_id, gesture)`) ; seul le CHECK du geste s'élargit, aux valeurs des
-- propositions.
--
-- ADDITIVE : le CHECK admet deux valeurs de plus ; toute ligne existante
-- (`substitution`) le tient déjà. Aucune ligne n'est lue ni réécrite.
--
-- Retour arrière : NON ÉCRIT, et c'est délibéré. Un brouillon n'est jamais
-- effacé : dès le premier brouillon de correction ou de complément, revenir à
-- `IN ('substitution')` demanderait d'effacer des saisies. Le code, lui, ne
-- redescend pas sous ce lot une fois des brouillons de ces gestes rangés :
-- l'ancien mapper lèverait sur leur geste.

SET lock_timeout = '5s';

ALTER TABLE "public"."accounting_adjustment_draft"
    DROP CONSTRAINT "accounting_adjustment_draft_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_draft_gesture_known"
        CHECK ("gesture" IN ('substitution', 'delivered_correction', 'supplement'));
