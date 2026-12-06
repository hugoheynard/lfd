-- LA RÉCUPÉRATION DE CONTENANT EN TROIS MODES — heure fixe, créneau, échéance
--
-- Retour arrière : `ALTER TABLE "public"."addresses" DROP CONSTRAINT
-- "addresses_crate_pickup_shape", DROP COLUMN "crate_pickup_mode", DROP COLUMN
-- "crate_pickup_end";` puis la même chose sur
-- "production"."production_order" (`production_order_crate_pickup_shape`).
-- Perd le mode et la fin des créneaux ; une heure posée reste lue comme une
-- heure fixe par l'ancien binaire.
--
-- Le moment d'une récupération se dit à une heure fixe, dans un créneau ou
-- avant une échéance (décidé par Hugo le 2026-12-06) : `crate_pickup_time`
-- devient l'heure fixe, le début du créneau ou l'échéance, et
-- `crate_pickup_end` la fin du créneau. Les mêmes colonnes sur le bon figé à
-- l'arrêt du fournil, pour que le dossier dise le même moment.
--
-- Ce qui existe est une heure fixe : le mode `fixed` est posé sur les lignes
-- qui portent une heure, AVANT le CHECK qui exige un mode.
--
-- ADDITIVE : deux colonnes nullables par table, un UPDATE borné aux lignes qui
-- portent déjà une heure, puis un CHECK.

SET lock_timeout = '5s';

ALTER TABLE "public"."addresses"
  ADD COLUMN IF NOT EXISTS "crate_pickup_mode" VARCHAR(16),
  ADD COLUMN IF NOT EXISTS "crate_pickup_end" VARCHAR(5)
    CONSTRAINT "addresses_crate_pickup_end_format"
      CHECK ("crate_pickup_end" IS NULL OR "crate_pickup_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

UPDATE "public"."addresses" SET "crate_pickup_mode" = 'fixed'
  WHERE "crate_pickup_time" IS NOT NULL AND "crate_pickup_mode" IS NULL;

ALTER TABLE "public"."addresses"
  ADD CONSTRAINT "addresses_crate_pickup_shape" CHECK (
    ("crate_pickup_time" IS NULL AND "crate_pickup_mode" IS NULL AND "crate_pickup_end" IS NULL)
    OR ("crate_pickup_mode" IN ('fixed', 'deadline') AND "crate_pickup_time" IS NOT NULL AND "crate_pickup_end" IS NULL)
    OR ("crate_pickup_mode" = 'slot' AND "crate_pickup_time" IS NOT NULL AND "crate_pickup_end" > "crate_pickup_time")
  );

ALTER TABLE "production"."production_order"
  ADD COLUMN IF NOT EXISTS "crate_pickup_mode" VARCHAR(16),
  ADD COLUMN IF NOT EXISTS "crate_pickup_end" VARCHAR(5)
    CONSTRAINT "production_order_crate_pickup_end_format"
      CHECK ("crate_pickup_end" IS NULL OR "crate_pickup_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

UPDATE "production"."production_order" SET "crate_pickup_mode" = 'fixed'
  WHERE "crate_pickup_time" IS NOT NULL AND "crate_pickup_mode" IS NULL;

ALTER TABLE "production"."production_order"
  ADD CONSTRAINT "production_order_crate_pickup_shape" CHECK (
    ("crate_pickup_time" IS NULL AND "crate_pickup_mode" IS NULL AND "crate_pickup_end" IS NULL)
    OR ("crate_pickup_mode" IN ('fixed', 'deadline') AND "crate_pickup_time" IS NOT NULL AND "crate_pickup_end" IS NULL)
    OR ("crate_pickup_mode" = 'slot' AND "crate_pickup_time" IS NOT NULL AND "crate_pickup_end" > "crate_pickup_time")
  );
