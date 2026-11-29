-- LE RETRAIT ENREGISTRÉ APRÈS COUP — lot P3 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 19
-- (« P3, précisé »).
--
-- Une attestation saisie après coup par la comptabilité porte sa marque :
-- l'instant de l'enregistrement, le motif, et si l'heure du retrait est
-- connue. `via` reste `manual` : aucun contrat du journal ne bouge.
--
-- ADDITIVE : trois colonnes, dont une NOT NULL avec défaut (vrai pour toute
-- ligne existante : un retrait gravé à l'instant du geste a une heure
-- connue). `recorded_after_the_fact_at` prend le type de `handed_over_at`,
-- `TIMESTAMP(3)` sans fuseau (20260907240000_remise_au_fournil), pour que la
-- comparaison du CHECK porte sur deux valeurs écrites de la même façon.
--
-- Retour arrière : supprimer les quatre contraintes, puis les trois colonnes.
-- Aucune ligne d'avant n'en dépend.

ALTER TABLE "handover"."order_handover"
    ADD COLUMN "recorded_after_the_fact_at" TIMESTAMP(3) NULL,
    ADD COLUMN "after_the_fact_reason" TEXT NULL,
    ADD COLUMN "handed_over_time_known" BOOLEAN NOT NULL DEFAULT true,
    -- L'instant d'enregistrement et le motif vont ensemble : une marque à
    -- moitié posée ne dirait pas pourquoi.
    ADD CONSTRAINT "order_handover_after_the_fact_paired"
        CHECK (("recorded_after_the_fact_at" IS NULL) = ("after_the_fact_reason" IS NULL)),
    ADD CONSTRAINT "order_handover_after_the_fact_reason_not_blank"
        CHECK ("after_the_fact_reason" IS NULL OR btrim("after_the_fact_reason") <> ''),
    -- Une heure inconnue n'existe que pour un retrait enregistré après coup :
    -- au comptoir, l'heure est celle du geste.
    ADD CONSTRAINT "order_handover_time_unknown_after_the_fact"
        CHECK ("handed_over_time_known" OR "recorded_after_the_fact_at" IS NOT NULL),
    -- On n'enregistre pas un retrait qui n'a pas encore eu lieu.
    ADD CONSTRAINT "order_handover_after_the_fact_not_before"
        CHECK ("recorded_after_the_fact_at" IS NULL OR "handed_over_at" <= "recorded_after_the_fact_at");
