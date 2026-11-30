-- LE MOTIF « GESTE NON RÉALISÉ SUR L'APPLICATION STAFF »
-- documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md
--
-- Un motif de plus pour le retrait enregistré après coup et l'arrêt constaté,
-- le premier que l'écran propose (décidé par Hugo le 2026-11-30).
--
-- ADDITIVE : la contrainte s'élargit d'une valeur, aucune ligne ne change.
-- Retour arrière : remettre la liste d'avant, tant qu'aucune trace ne porte
-- la valeur nouvelle.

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
        'substitution_not_declared'
    ));
