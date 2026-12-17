-- LES PARTIES DU DOSSIER DU JOUR — Réglages › Production (Hugo, 2026-12-17).
-- Chaque partie du dossier s'active ou se retire : la colonne nomme celles que
-- la maison retire. Vide, le papier d'hier : la ligne existante ne change pas
-- de sens. Les pages « par tranche horaire » n'y sont pas : elles ont déjà
-- leur colonne, `dossier_calendar`. Aucun droit accordé ici : la page s'écrit
-- sous `production_settings`.
--
-- ADDITIVE. Retour arrière, sans perte de donnée servie :
--   ALTER TABLE "production"."production_display_settings"
--     DROP CONSTRAINT "production_display_settings_dossier_hidden_parts",
--     DROP COLUMN "dossier_hidden_parts";

SET lock_timeout = '5s';

ALTER TABLE "production"."production_display_settings"
    ADD COLUMN "dossier_hidden_parts" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD CONSTRAINT "production_display_settings_dossier_hidden_parts"
        CHECK ("dossier_hidden_parts" <@ ARRAY['cover', 'recap', 'orders', 'deliveryNotes', 'resupplies', 'functionSheets', 'crates']::TEXT[]);
