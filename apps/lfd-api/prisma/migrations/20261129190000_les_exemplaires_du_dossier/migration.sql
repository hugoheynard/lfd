-- LES EXEMPLAIRES DU DOSSIER DU JOUR — Réglages › Production (2026-11-29).
-- Combien de fois chaque document d'une partie du dossier sort : la fenêtre
-- d'impression part de ces nombres, le dossier rangé à l'arrêt les applique.
-- Une ligne, clé naturelle `house` ; ligne absente : un exemplaire partout,
-- deux pour le BL — le papier d'avant ce réglage. Aucun droit accordé ici :
-- la page se lit et s'écrit sous `production_settings`.
--
-- ADDITIVE. Retour arrière, sans perte de donnée servie :
--   DROP TABLE "production"."production_dossier_copy_settings";

CREATE TABLE "production"."production_dossier_copy_settings" (
    "key" TEXT NOT NULL,
    "cover" SMALLINT NOT NULL DEFAULT 1,
    "recap" SMALLINT NOT NULL DEFAULT 1,
    "calendar" SMALLINT NOT NULL DEFAULT 1,
    "orders" SMALLINT NOT NULL DEFAULT 1,
    "delivery_notes" SMALLINT NOT NULL DEFAULT 2,
    "resupplies" SMALLINT NOT NULL DEFAULT 1,
    "function_sheets" SMALLINT NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by_staff_id" TEXT NOT NULL,
    "updated_by_name" TEXT,

    CONSTRAINT "production_dossier_copy_settings_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "production_dossier_copy_settings_single_row" CHECK ("key" = 'house'),
    CONSTRAINT "production_dossier_copy_settings_cover" CHECK ("cover" BETWEEN 1 AND 5),
    CONSTRAINT "production_dossier_copy_settings_recap" CHECK ("recap" BETWEEN 1 AND 5),
    CONSTRAINT "production_dossier_copy_settings_calendar" CHECK ("calendar" BETWEEN 1 AND 5),
    CONSTRAINT "production_dossier_copy_settings_orders" CHECK ("orders" BETWEEN 1 AND 5),
    CONSTRAINT "production_dossier_copy_settings_delivery_notes" CHECK ("delivery_notes" BETWEEN 1 AND 5),
    CONSTRAINT "production_dossier_copy_settings_resupplies" CHECK ("resupplies" BETWEEN 1 AND 5),
    CONSTRAINT "production_dossier_copy_settings_function_sheets" CHECK ("function_sheets" BETWEEN 1 AND 5)
);
