-- LA CAUSE D'UNE VERSION DE BON CORRIGÉE APRÈS LA REMISE — lot P6 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 34.
--
-- Un bon remis dont le livré est corrigé après coup prend une nouvelle version,
-- figée sous la cause `corrected_after_handover`. Le CHECK
-- `delivery_note_version_cause_known` s'élargit à cette valeur.
--
-- ADDITIVE : le CHECK admet tout ce qu'il admettait. Aucune ligne ne change.
-- Une seule transaction : la contrainte n'est jamais absente.
--
-- Retour arrière : remettre le CHECK à sa liste d'avant, une fois les versions
-- `corrected_after_handover` absentes (une version est une trace : un retour
-- arrière avec des corrections validées refuse).

ALTER TABLE "public"."delivery_note_version"
    DROP CONSTRAINT "delivery_note_version_cause_known",
    ADD CONSTRAINT "delivery_note_version_cause_known" CHECK ("cause" IN (
        'born',
        'departure_decided',
        'replanned',
        'corrected_after_handover'
    ));
