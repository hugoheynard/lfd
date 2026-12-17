-- L'ORDRE DES FICHES DU DOSSIER DU JOUR — Réglages › Production (Hugo, 2026-12-17).
-- Les fiches de commande sortent par numéro de commande (le papier d'hier, le
-- défaut), par heure prévue, par ordre alphabétique des clients, ou par heure
-- prévue puis par client. Une colonne du rangement du fournil ; la ligne
-- existante ne change pas de sens. Aucun droit accordé ici : la page s'écrit
-- sous `production_settings`.
--
-- ADDITIVE. Retour arrière, sans perte de donnée servie :
--   ALTER TABLE "production"."production_display_settings"
--     DROP CONSTRAINT "production_display_settings_dossier_sheet_order",
--     DROP COLUMN "dossier_sheet_order";

SET lock_timeout = '5s';

ALTER TABLE "production"."production_display_settings"
    ADD COLUMN "dossier_sheet_order" TEXT NOT NULL DEFAULT 'reference',
    ADD CONSTRAINT "production_display_settings_dossier_sheet_order"
        CHECK ("dossier_sheet_order" IN ('reference', 'due_time', 'customer', 'due_time_customer'));
