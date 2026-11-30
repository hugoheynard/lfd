-- LA CAUSE « AUTRE » DE L'ANNULATION CONSTATÉE
-- documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md
--
-- Une cause de plus, `other`, pour une commande qui ne partira jamais pour une
-- raison que les trois autres ne disent pas ; sa précision est obligatoire,
-- tenue par le domaine (décidé par Hugo le 2026-11-30). La trace des
-- rattrapages admet déjà `other`.
--
-- ADDITIVE : deux contraintes s'élargissent d'une valeur, aucune ligne ne
-- change. Retour arrière : remettre les listes d'avant, tant qu'aucune
-- commande ni proposition ne porte la valeur nouvelle.

ALTER TABLE "public"."orders"
    DROP CONSTRAINT "orders_cancellation_observed_cause_known",
    ADD CONSTRAINT "orders_cancellation_observed_cause_known"
        CHECK ("cancellation_observed_cause" IS NULL
            OR "cancellation_observed_cause" IN ('not_delivered_by_us', 'customer_absent', 'duplicate', 'other'));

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
    );
