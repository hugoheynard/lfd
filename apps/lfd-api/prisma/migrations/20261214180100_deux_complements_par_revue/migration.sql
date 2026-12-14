-- DEUX COMPLÉMENTS POUR UNE REVUE DU BON REMIS — documentation/comptabilite/
-- facturation/plan-revoir-le-bon-remis.md, § 2.7.
--
-- Au prix d'origine, la remise de plafond se pose sur tout son complément :
-- une revue qui porte des remplacements au prix d'origine ET des articles en
-- plus écrit donc DEUX compléments pour une seule proposition — un
-- `substitution` (les remplaçants, ramenés à leur cible) et un `supplement`
-- (les articles en plus, à leur prix). L'unicité du lien passe de
-- `proposal_id` à `(proposal_id, kind)` : une proposition nomme toujours au
-- plus un complément de chaque sorte.
--
-- L'index neuf est créé AVANT que l'ancien soit retiré : l'unicité n'est
-- jamais absente. Toute ligne existante le tient (l'ancien index, plus
-- strict, la tenait déjà). Aucune ligne n'est écrite.
--
-- Retour arrière : recréer `order_supplement_proposal_id_key` sur
-- `proposal_id` seul, puis retirer l'index neuf — une fois aucune proposition
-- à deux compléments en base (sinon la création refuse).

SET lock_timeout = '5s';

CREATE UNIQUE INDEX "order_supplement_proposal_id_kind_key"
    ON "public"."order_supplement" ("proposal_id", "kind");

DROP INDEX "public"."order_supplement_proposal_id_key";
