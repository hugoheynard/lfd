-- LES MOTIFS DE « REVOIR LE BON REMIS » — documentation/commandes/back-office/
-- revoir-le-bon-remis/SPEC.md, § 4 « Motif ».
--
-- La revue du bon remis gagne cinq motifs, distincts pour qu'un suivi qualité
-- par article puisse les lire : `quality_rejected_before_departure`,
-- `quality_refused_at_delivery`, `damaged_in_transit`, `incomplete_batch`,
-- `preparation_error`. Ils ne valent QUE pour le geste `delivered_review` ;
-- les quatre autres gestes gardent leur liste.
--
-- Quatre CHECK s'élargissent, là où une revue écrit son motif commun :
-- 1. `accounting_adjustment_proposal` : la branche `delivered_review` ;
-- 2. `accounting_adjustment` : la trace (une liste commune à tous les gestes) ;
-- 3. `delivery_note_correction` : la correction du bon qu'écrit une revue ;
-- 4. `order_supplement` : le lien du complément qu'écrit une revue.
-- Les motifs propres des lignes (`accounting_adjustment.line_reasons`, jsonb)
-- n'ont pas de CHECK de valeur : le domaine les juge.
--
-- ADDITIVE : chaque CHECK admet tout ce qu'il admettait ; aucune ligne n'est
-- écrite. Une seule transaction : les contraintes ne sont jamais absentes.
--
-- Retour arrière : remettre les quatre CHECK à leur liste de
-- 20261214180000_revoir_le_bon_remis (et 20261130100000 pour la trace), une
-- fois aucune ligne ne portant un des cinq motifs (sinon la recréation refuse).

SET lock_timeout = '5s';

ALTER TABLE "public"."accounting_adjustment_proposal"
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
                'quality_rejected_before_departure',
                'quality_refused_at_delivery',
                'damaged_in_transit',
                'incomplete_batch',
                'shortfall_not_declared',
                'preparation_error',
                'substitution_not_declared',
                'surplus_not_declared',
                'other'
            ))
    );

ALTER TABLE "public"."accounting_adjustment"
    DROP CONSTRAINT "accounting_adjustment_reason_code_known",
    ADD CONSTRAINT "accounting_adjustment_reason_code_known" CHECK ("reason_code" IN (
        'not_recorded_in_staff_app',
        'scan_missed',
        'driver_offline',
        'handed_without_counter',
        'other',
        'not_delivered_by_us',
        'customer_absent',
        'duplicate',
        'shortfall_not_declared',
        'surplus_not_declared',
        'substitution_not_declared',
        'quality_rejected_before_departure',
        'quality_refused_at_delivery',
        'damaged_in_transit',
        'incomplete_batch',
        'preparation_error'
    ));

ALTER TABLE "public"."delivery_note_correction"
    DROP CONSTRAINT "delivery_note_correction_reason_code_known",
    ADD CONSTRAINT "delivery_note_correction_reason_code_known" CHECK ("reason_code" IN (
        'shortfall_not_declared',
        'substitution_not_declared',
        'surplus_not_declared',
        'other',
        'quality_rejected_before_departure',
        'quality_refused_at_delivery',
        'damaged_in_transit',
        'incomplete_batch',
        'preparation_error'
    ));

ALTER TABLE "public"."order_supplement"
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
        'preparation_error'
    ));
