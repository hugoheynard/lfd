-- RETOUR ARRIÈRE de 20261201100200_la_cause_de_la_reference_corrigee
-- (documentation/commandes/passation/reference-de-commande-du-client.md, § 7).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- À jouer une fois les versions `external_number_corrected` absentes : une
-- version est une trace, et le CHECK d'avant la refuserait (un retour arrière
-- après une correction de référence échoue plutôt que d'effacer un papier
-- sorti). Le binaire d'avant ne lève plus le fait qui la produit.

ALTER TABLE "public"."delivery_note_version"
    DROP CONSTRAINT "delivery_note_version_cause_known",
    ADD CONSTRAINT "delivery_note_version_cause_known" CHECK ("cause" IN (
        'born',
        'departure_decided',
        'replanned',
        'corrected_after_handover'
    ));
