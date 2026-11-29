-- LA DÉCISION « RAPPORTER » CONSTATÉE APRÈS COUP — lot P4 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 13.2
-- (R2, `brought_back`).
--
-- Quand la comptabilité constate qu'un arrêt resté ouvert a été rapporté au
-- dépôt, la livraison écrit la décision « rapporter » de l'arrêt : c'est elle
-- que la composition lit pour proposer la commande à replacer
-- (`PrismaBroughtBackOrdersReader`). Une seule source de vérité.
--
-- Une telle décision n'a pas toujours été ouverte par un signalement : le
-- livreur a pu rentrer sans rien déclarer. Elle porte donc sa source,
-- `adjustment`, et c'est la seule à pouvoir naître sans signalement.
--
-- ADDITIVE : `opened_by_incident_id` devient nullable (toute ligne existante
-- le porte) ; `source` passe de 8 à 16 caractères (`adjustment` en fait 10 ;
-- un `VARCHAR` qui s'allonge ne réécrit pas la table) ; le CHECK des sources
-- s'élargit d'une valeur ; un CHECK neuf dit
-- qu'une décision sans signalement vient d'un rattrapage — toute ligne
-- existante le satisfait, puisqu'elle porte son signalement — et un autre
-- qu'un rattrapage a toujours son auteur, comme une réponse du commercial
-- (aucune ligne existante n'a cette source).
--
-- Retour arrière : une fois les lignes `adjustment` absentes, supprimer les
-- deux CHECK neufs, remettre le CHECK des sources à
-- `('staff', 'setting')`, puis `SET NOT NULL` ; `source` peut rester à 16.

ALTER TABLE "delivery"."stop_decision"
    ALTER COLUMN "opened_by_incident_id" DROP NOT NULL,
    ALTER COLUMN "source" TYPE VARCHAR(16),
    DROP CONSTRAINT "stop_decision_source_known",
    ADD CONSTRAINT "stop_decision_source_known"
      CHECK ("source" IS NULL OR "source" IN ('staff', 'setting', 'adjustment')),
    ADD CONSTRAINT "stop_decision_opened_by_incident_or_adjustment"
      -- `IS NOT DISTINCT FROM` : une source nulle (décision à décider) ne
      -- passe pas le CHECK par la sémantique de NULL.
      CHECK ("opened_by_incident_id" IS NOT NULL OR "source" IS NOT DISTINCT FROM 'adjustment'),
    ADD CONSTRAINT "stop_decision_adjustment_has_author"
      CHECK ("source" IS DISTINCT FROM 'adjustment'
        OR ("decided_by" IS NOT NULL AND "decided_by_name" IS NOT NULL));
