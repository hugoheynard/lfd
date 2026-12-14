-- « REVOIR LE BON REMIS », LE GESTE COMPOSÉ — documentation/comptabilite/
-- facturation/plan-revoir-le-bon-remis.md, lot B (§§ 2.6 à 2.10).
--
-- Une proposition `delivered_review` porte, en un geste, le livré corrigé,
-- des articles remplacés et des articles en plus. Son motif commun est l'un
-- de l'union des trois gestes qu'elle réunit ; chaque ligne peut porter le
-- sien, rangé dans le `payload`.
--
-- 1. `accounting_adjustment_proposal` : le geste `delivered_review` et sa
--    liste de motifs (l'union : `shortfall_not_declared`,
--    `substitution_not_declared`, `surplus_not_declared`, `other`). Chaque
--    geste garde SA liste ; celles des quatre autres sont recopiées telles
--    quelles.
-- 2. `accounting_adjustment` : le geste neuf (les motifs y sont déjà), tracé
--    validé seulement (`accounting_adjustment_delivered_review_validated`),
--    et `line_reasons` : les motifs propres des lignes, NULL pour tout autre
--    geste et pour une revue sans motif propre.
-- 3. `accounting_adjustment_draft` : le brouillon du geste neuf.
-- 4. `delivery_note_correction` et `order_supplement` : la correction et le
--    lien qu'écrit une revue portent son motif commun, qui peut être l'un
--    des quatre. Chacun gagne les motifs qui lui manquaient.
--
-- ADDITIVE : chaque CHECK admet tout ce qu'il admettait ; le CHECK neuf ne
-- vise qu'un geste qu'aucune ligne ne porte encore ; la colonne est nullable,
-- sans valeur par défaut. Les déclencheurs d'ajout seul ne jouent pas : aucune
-- ligne n'est écrite. Une seule transaction : les contraintes ne sont jamais
-- absentes.
--
-- Retour arrière : remettre les six CHECK à leur liste d'avant, retirer le
-- CHECK neuf et la colonne, une fois aucune ligne `delivered_review` en base
-- (la trace est en ajout seul : un retour arrière avec des revues validées
-- refuse).

SET lock_timeout = '5s';

ALTER TABLE "public"."accounting_adjustment_proposal"
    DROP CONSTRAINT "accounting_adjustment_proposal_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_proposal_gesture_known" CHECK ("gesture" IN (
        'observed_cancellation',
        'delivered_correction',
        'supplement',
        'substitution',
        'delivered_review'
    )),
    DROP CONSTRAINT "accounting_adjustment_proposal_reason_code_known",
    ADD CONSTRAINT "accounting_adjustment_proposal_reason_code_known" CHECK (
        ("gesture" = 'observed_cancellation'
            AND "reason_code" IN ('not_delivered_by_us', 'customer_absent', 'duplicate', 'other'))
        OR ("gesture" = 'delivered_correction'
            AND "reason_code" IN ('shortfall_not_declared', 'other'))
        OR ("gesture" = 'supplement'
            AND "reason_code" IN ('surplus_not_declared', 'other'))
        OR ("gesture" = 'substitution'
            AND "reason_code" IN ('substitution_not_declared', 'other'))
        OR ("gesture" = 'delivered_review'
            AND "reason_code" IN (
                'shortfall_not_declared',
                'substitution_not_declared',
                'surplus_not_declared',
                'other'
            ))
    );

ALTER TABLE "public"."accounting_adjustment"
    ADD COLUMN "line_reasons" JSONB,
    DROP CONSTRAINT "accounting_adjustment_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_gesture_known" CHECK ("gesture" IN (
        'handover_recorded',
        'stop_handed_over',
        'stop_already_handed_over',
        'stop_brought_back',
        'stop_order_cancelled',
        'observed_cancellation',
        'delivered_correction',
        'supplement',
        'substitution',
        'delivered_review'
    )),
    ADD CONSTRAINT "accounting_adjustment_delivered_review_validated" CHECK (
        "gesture" <> 'delivered_review' OR "proposal_id" IS NOT NULL
    ),
    ADD CONSTRAINT "accounting_adjustment_line_reasons_shape" CHECK (
        "line_reasons" IS NULL
        OR ("gesture" = 'delivered_review' AND jsonb_typeof("line_reasons") = 'array')
    );

ALTER TABLE "public"."accounting_adjustment_draft"
    DROP CONSTRAINT "accounting_adjustment_draft_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_draft_gesture_known" CHECK ("gesture" IN (
        'substitution',
        'delivered_correction',
        'supplement',
        'delivered_review'
    ));

ALTER TABLE "public"."delivery_note_correction"
    DROP CONSTRAINT "delivery_note_correction_reason_code_known",
    ADD CONSTRAINT "delivery_note_correction_reason_code_known" CHECK ("reason_code" IN (
        'shortfall_not_declared',
        'substitution_not_declared',
        'surplus_not_declared',
        'other'
    ));

ALTER TABLE "public"."order_supplement"
    DROP CONSTRAINT "order_supplement_reason_code_known",
    ADD CONSTRAINT "order_supplement_reason_code_known" CHECK ("reason_code" IN (
        'surplus_not_declared',
        'substitution_not_declared',
        'shortfall_not_declared',
        'other'
    ));
