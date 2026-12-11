-- LE CONTENU DU DOSSIER DU JOUR — Réglages › Production (Hugo, 2026-12-11).
-- L'ordre des produits dans chaque catégorie du dossier (la plus grosse
-- quantité d'abord, ou l'alphabet), et les pages « par tranche horaire »
-- (tirées ou non). Deux colonnes du rangement du fournil ; les défauts sont le
-- papier tel qu'il sort aujourd'hui, la ligne existante ne change pas de sens.
-- Aucun droit accordé ici : la page s'écrit sous `production_settings`.
--
-- ADDITIVE. Retour arrière, sans perte de donnée servie :
--   ALTER TABLE "production"."production_display_settings"
--     DROP CONSTRAINT "production_display_settings_dossier_line_order",
--     DROP COLUMN "dossier_line_order",
--     DROP COLUMN "dossier_calendar";

SET lock_timeout = '5s';

ALTER TABLE "production"."production_display_settings"
    ADD COLUMN "dossier_line_order" TEXT NOT NULL DEFAULT 'quantity',
    ADD COLUMN "dossier_calendar" BOOLEAN NOT NULL DEFAULT true,
    ADD CONSTRAINT "production_display_settings_dossier_line_order"
        CHECK ("dossier_line_order" IN ('quantity', 'alphabetical'));
