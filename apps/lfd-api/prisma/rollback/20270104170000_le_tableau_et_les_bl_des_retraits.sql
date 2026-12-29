-- Retour arrière de `20270104170000_le_tableau_et_les_bl_des_retraits` : le format
-- « tableau et BL » redevient « tableau », puis le CHECK d'avant est reposé.

UPDATE "production"."production_display_settings"
    SET "dossier_public_pickup_layout" = 'table'
    WHERE "dossier_public_pickup_layout" = 'table_and_notes';

ALTER TABLE "production"."production_display_settings"
    DROP CONSTRAINT "production_display_settings_dossier_public_pickup_layout",
    ADD CONSTRAINT "production_display_settings_dossier_public_pickup_layout"
        CHECK ("dossier_public_pickup_layout" IN ('sheets', 'table'));
