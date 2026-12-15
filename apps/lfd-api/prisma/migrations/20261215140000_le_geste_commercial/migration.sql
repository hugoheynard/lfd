-- LE GESTE COMMERCIAL SUR UNE LIGNE REMISE — lot 2 du plan
-- documentation/comptabilite/facturation/plan-geste-commercial.md, §§ 2.1,
-- 2.3 et 7.
--
-- 1. `order_lines.pricing_gesture` (jsonb, nullable) : le geste ponctuel figé
--    avec le prix de la ligne — `{ mode, value, chainUnitMillicents,
--    reasonCode }`. `NULL` = aucun geste, vrai pour toute ligne existante.
-- 2. `order_supplement_kind_known` admet `gesture` : le complément d'une revue
--    qui porte les N articles d'un geste (au plus un par revue, tenu par
--    l'unicité `(proposal_id, kind)`). `order_supplement_substitution_shape`
--    ne vise que `substitution` (vérifié le 2026-12-15) : un lien `gesture`
--    n'a ni article remplacé ni correction, comme un `supplement`.
-- 3. `order_supplement_reason_code_known` admet les motifs du geste :
--    `damaged_goods`, `quality_issue`, `late_delivery`, `goodwill` (`other`
--    y est déjà).
--
-- ADDITIVE : une colonne nullable sans défaut ; chaque CHECK admet tout ce
-- qu'il admettait ; aucune ligne n'est écrite. Une seule transaction : les
-- contraintes ne sont jamais absentes.
--
-- Retour arrière : sans perte jusqu'au premier geste écrit. Remettre les deux
-- CHECK à leur liste de 20261129170100 et 20261214190000, puis retirer la
-- colonne. Après le premier geste, `pricing_gesture` et `kind = gesture` sont
-- sur des factures émises : la migration est irréversible ce jour-là.

SET lock_timeout = '5s';

ALTER TABLE "public"."order_lines"
    ADD COLUMN "pricing_gesture" JSONB;

ALTER TABLE "public"."order_supplement"
    DROP CONSTRAINT "order_supplement_kind_known",
    ADD CONSTRAINT "order_supplement_kind_known"
        CHECK ("kind" IN ('supplement', 'substitution', 'gesture')),
    DROP CONSTRAINT "order_supplement_reason_code_known",
    ADD CONSTRAINT "order_supplement_reason_code_known" CHECK ("reason_code" IN (
        'surplus_not_declared',
        'substitution_not_declared',
        'shortfall_not_declared',
        'other',
        'quality_rejected_before_departure',
        'quality_refused_at_delivery',
        'damaged_in_transit',
        'incomplete_batch',
        'preparation_error',
        'damaged_goods',
        'quality_issue',
        'late_delivery',
        'goodwill'
    ));
