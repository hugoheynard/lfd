-- LA CAUSE D'UNE VERSION DE BON RÉÉDITÉE POUR LA RÉFÉRENCE DU CLIENT
-- (documentation/commandes/passation/plan-numero-de-commande-externe.md, X15,
-- lot N4).
--
-- Une correction de la référence de commande du client sur une commande qui
-- a déjà son bon fait monter la version de chaque bon vivant, figée sous la
-- cause `external_number_corrected`. Le CHECK
-- `delivery_note_version_cause_known` s'élargit à cette valeur.
--
-- ADDITIVE : le CHECK admet tout ce qu'il admettait. Aucune ligne ne change.
-- Une seule transaction : la contrainte n'est jamais absente.
--
-- Retour arrière : `prisma/rollback/20261201100200_la_cause_de_la_reference_corrigee.sql`.
SET lock_timeout = '5s';

ALTER TABLE "public"."delivery_note_version"
    DROP CONSTRAINT "delivery_note_version_cause_known",
    ADD CONSTRAINT "delivery_note_version_cause_known" CHECK ("cause" IN (
        'born',
        'departure_decided',
        'replanned',
        'corrected_after_handover',
        'external_number_corrected'
    ));
