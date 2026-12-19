-- LE TABLEAU DES RETRAITS PARTICULIERS — Réglages › Production (décidé par
-- Hugo le 2026-12-19). Les commandes de particuliers en retrait sortent du
-- dossier du jour en fiches et BL (`sheets`, le papier d'hier, le défaut), ou
-- en une ligne d'un tableau par point de retrait (`table`). Le tableau est
-- une partie du dossier, réglée en exemplaires comme les autres (un par
-- défaut). Aucun droit accordé ici : la page s'écrit sous `production_settings`.
--
-- ADDITIVE : deux colonnes avec leur défaut, les lignes existantes ne
-- changent pas de sens. Retour arrière : `prisma/rollback/20261228090000_le_tableau_des_retraits_particuliers.sql`.

SET lock_timeout = '5s';

ALTER TABLE "production"."production_display_settings"
    ADD COLUMN "dossier_public_pickup_layout" TEXT NOT NULL DEFAULT 'sheets',
    ADD CONSTRAINT "production_display_settings_dossier_public_pickup_layout"
        CHECK ("dossier_public_pickup_layout" IN ('sheets', 'table'));

ALTER TABLE "production"."production_dossier_copy_settings"
    ADD COLUMN "pickup_table" SMALLINT NOT NULL DEFAULT 1
        CONSTRAINT "production_dossier_copy_settings_pickup_table" CHECK ("pickup_table" BETWEEN 1 AND 5);
