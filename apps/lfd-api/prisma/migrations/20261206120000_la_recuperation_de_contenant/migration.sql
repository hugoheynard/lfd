-- LA RÉCUPÉRATION DE CONTENANT — une consigne par adresse de livraison
--
-- Retour arrière : `ALTER TABLE "public"."addresses" DROP COLUMN "crate_pickup_time",
-- DROP COLUMN "crate_pickup_day";` (leurs CHECK partent avec elles). Perd les
-- consignes posées entre-temps ; le journal garde qui les a posées.
--
-- Le commercial coche « récupération de contenant » sur la fiche d'une adresse : le
-- contenant se récupère à une heure dite, le jour même ou le lendemain. Une
-- consigne AFFICHÉE seulement (décidé par Hugo le 2026-12-06).
--
-- Deux colonnes nullables, toutes deux nulles ou toutes deux posées : « un
-- contenant sans heure » ne s'écrit pas. Des colonnes et non des clés de
-- `delivery_specs`, pour la raison de `deposit_allowed` : ce `jsonb` se
-- réécrit d'un bloc, et un front qui ne connaît pas la clé l'effacerait.
--
-- Strictement ADDITIVE : deux colonnes nullables, sans défaut ; Postgres ne
-- réécrit pas la table.

SET lock_timeout = '5s';

ALTER TABLE "public"."addresses"
  ADD COLUMN IF NOT EXISTS "crate_pickup_time" VARCHAR(5)
    CONSTRAINT "addresses_crate_pickup_time_format"
      CHECK ("crate_pickup_time" IS NULL OR "crate_pickup_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN IF NOT EXISTS "crate_pickup_day" VARCHAR(16)
    CONSTRAINT "addresses_crate_pickup_day_known"
      CHECK ("crate_pickup_day" IS NULL OR "crate_pickup_day" IN ('same_day', 'next_day'));

ALTER TABLE "public"."addresses"
  ADD CONSTRAINT "addresses_crate_pickup_pair"
    CHECK (("crate_pickup_time" IS NULL) = ("crate_pickup_day" IS NULL));
