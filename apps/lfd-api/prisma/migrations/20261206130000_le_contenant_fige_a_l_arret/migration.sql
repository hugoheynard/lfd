-- LA RÉCUPÉRATION DE CONTENANT, FIGÉE À L'ARRÊT
--
-- Retour arrière : `ALTER TABLE "production"."production_order" DROP COLUMN
-- "crate_pickup_time", DROP COLUMN "crate_pickup_day";` (leurs CHECK partent
-- avec elles), puis `ALTER TABLE "production"."production_dossier_copy_settings"
-- DROP COLUMN "crates";`. Perd les consignes figées entre-temps ; un dossier déjà archivé
-- les garde imprimées.
--
-- Le commerce recopie au bon de chaque livraison la récupération de contenant
-- de l'adresse (décidé par Hugo le 2026-12-06) ; le dossier du jour en liste
-- les moments en dernière partie, réglée en exemplaires comme les autres
-- (`production_dossier_copy_settings.crates`, un par défaut). Deux colonnes nullables, ensemble ou rien :
-- `NULL` dit retrait, sans contenant, ou commande figée avant la colonne.
--
-- Strictement ADDITIVE : deux colonnes nullables sans défaut, Postgres ne
-- réécrit pas la table ; les déclencheurs `day_change` ne voient pas un
-- `ALTER TABLE`.

SET lock_timeout = '5s';

ALTER TABLE "production"."production_order"
  ADD COLUMN IF NOT EXISTS "crate_pickup_time" VARCHAR(5)
    CONSTRAINT "production_order_crate_pickup_time_format"
      CHECK ("crate_pickup_time" IS NULL OR "crate_pickup_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN IF NOT EXISTS "crate_pickup_day" VARCHAR(16)
    CONSTRAINT "production_order_crate_pickup_day_known"
      CHECK ("crate_pickup_day" IS NULL OR "crate_pickup_day" IN ('same_day', 'next_day'));

ALTER TABLE "production"."production_order"
  ADD CONSTRAINT "production_order_crate_pickup_pair"
    CHECK (("crate_pickup_time" IS NULL) = ("crate_pickup_day" IS NULL));

ALTER TABLE "production"."production_dossier_copy_settings"
  ADD COLUMN IF NOT EXISTS "crates" SMALLINT NOT NULL DEFAULT 1
    CONSTRAINT "production_dossier_copy_settings_crates" CHECK ("crates" BETWEEN 1 AND 5);
