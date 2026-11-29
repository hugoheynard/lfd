-- LE REMPLACEMENT DANS LA VALIDATION À DEUX — lot P7b du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 35 (« Dans la validation à deux ») révisé par le § 36.
--
-- 1. `accounting_adjustment_proposal` : le geste `substitution` et sa liste de
--    motifs — `substitution_not_declared`, `other`. Chaque geste garde SA
--    liste ; celles des trois autres sont recopiées telles quelles.
-- 2. `accounting_adjustment` : le geste et le motif neufs (`other` y est
--    déjà) ; un remplacement ne se trace que validé, comme les trois autres
--    gestes d'argent (`accounting_adjustment_substitution_validated`).
--
-- ADDITIVE : chaque CHECK admet tout ce qu'il admettait, et le CHECK neuf ne
-- vise qu'un geste qu'aucune ligne ne porte encore. Le déclencheur d'ajout
-- seul de la trace ne joue pas : aucune ligne n'est écrite. Une seule
-- transaction : les contraintes ne sont jamais absentes.
--
-- Retour arrière : remettre les quatre CHECK à leur liste d'avant et retirer le
-- CHECK neuf, une fois les lignes `substitution` absentes (la trace est en
-- ajout seulement : un retour arrière avec des remplacements validés refuse).

ALTER TABLE "public"."accounting_adjustment_proposal"
    DROP CONSTRAINT "accounting_adjustment_proposal_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_proposal_gesture_known" CHECK ("gesture" IN (
        'observed_cancellation',
        'delivered_correction',
        'supplement',
        'substitution'
    )),
    DROP CONSTRAINT "accounting_adjustment_proposal_reason_code_known",
    ADD CONSTRAINT "accounting_adjustment_proposal_reason_code_known" CHECK (
        ("gesture" = 'observed_cancellation'
            AND "reason_code" IN ('not_delivered_by_us', 'customer_absent', 'duplicate'))
        OR ("gesture" = 'delivered_correction'
            AND "reason_code" IN ('shortfall_not_declared', 'other'))
        OR ("gesture" = 'supplement'
            AND "reason_code" IN ('surplus_not_declared', 'other'))
        OR ("gesture" = 'substitution'
            AND "reason_code" IN ('substitution_not_declared', 'other'))
    );

ALTER TABLE "public"."accounting_adjustment"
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
        'substitution'
    )),
    DROP CONSTRAINT "accounting_adjustment_reason_code_known",
    ADD CONSTRAINT "accounting_adjustment_reason_code_known" CHECK ("reason_code" IN (
        'scan_missed',
        'driver_offline',
        'handed_without_counter',
        'other',
        'not_delivered_by_us',
        'customer_absent',
        'duplicate',
        'shortfall_not_declared',
        'surplus_not_declared',
        'substitution_not_declared'
    )),
    ADD CONSTRAINT "accounting_adjustment_substitution_validated" CHECK (
        "gesture" <> 'substitution' OR "proposal_id" IS NOT NULL
    );
