-- LE TABLEAU ET LES BL DES RETRAITS PARTICULIERS (décidé par Hugo le 2026-12-29).
--
-- Un troisième format au dossier du jour : `table_and_notes`, le tableau par point
-- de retrait suivi des BL de ses commandes, sans fiche. Le CHECK est élargi dans
-- une seule instruction : la contrainte n'est jamais absente. ADDITIVE : le
-- réglage en place ne change pas.
--
-- Retour arrière : `prisma/rollback/20270104170000_le_tableau_et_les_bl_des_retraits.sql`.

SET lock_timeout = '5s';

ALTER TABLE "production"."production_display_settings"
    DROP CONSTRAINT "production_display_settings_dossier_public_pickup_layout",
    ADD CONSTRAINT "production_display_settings_dossier_public_pickup_layout"
        CHECK ("dossier_public_pickup_layout" IN ('sheets', 'table', 'table_and_notes'));
