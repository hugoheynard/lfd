-- LES FENÊTRES DE LIVRAISON, PAR ZONE — plan
-- `documentation/livraisons/plan-fenetres-par-zone.md`, § 3.2.
--
-- ADDITIVE : un type neuf, une colonne neuve à défaut (`commercial`, la source
-- d'aujourd'hui : toute zone existante se comporte comme avant) et une table
-- neuve. Rien n'est lu ni converti ; `addresses.delivery_specs` n'est pas touché.
--
-- Les CHECK tiennent ce qui ne regarde qu'UNE règle : début avant fin (les
-- heures `HH:MM` se comparent comme du texte), pas positif, plage divisible par
-- le pas — un dernier morceau tronqué serait un créneau que personne n'a voulu.
-- Le format `HH:MM` est tenu aussi : c'est lui qui rend sûre la conversion en
-- minutes du CHECK de divisibilité.
-- Le chevauchement entre règles est refusé par l'agrégat `DeliveryZoneSchedule`.
--
-- Retour arrière : `prisma/rollback/20261202120000_les_fenetres_de_livraison_par_zone.sql`.

SET lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "public"."delivery_window_source" AS ENUM ('commercial', 'generated');

-- AlterTable
ALTER TABLE "public"."delivery_zones" ADD COLUMN "window_source" "public"."delivery_window_source" NOT NULL DEFAULT 'commercial';

-- CreateTable
CREATE TABLE "public"."delivery_zone_window_rules" (
    "id" TEXT NOT NULL,
    "zone_id" TEXT NOT NULL,
    "weekday" TEXT,
    "start_time" TEXT NOT NULL,
    "end_time" TEXT NOT NULL,
    "slot_minutes" INTEGER NOT NULL,
    "badge" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_zone_window_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "delivery_zone_window_rules_time_format" CHECK (
        "start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    ),
    CONSTRAINT "delivery_zone_window_rules_range" CHECK ("start_time" < "end_time"),
    CONSTRAINT "delivery_zone_window_rules_step_positive" CHECK ("slot_minutes" > 0),
    CONSTRAINT "delivery_zone_window_rules_step_divides" CHECK (
        (
            (split_part("end_time", ':', 1)::int * 60 + split_part("end_time", ':', 2)::int)
            - (split_part("start_time", ':', 1)::int * 60 + split_part("start_time", ':', 2)::int)
        ) % "slot_minutes" = 0
    )
);

-- CreateIndex
CREATE INDEX "delivery_zone_window_rules_zone_id_weekday_idx" ON "public"."delivery_zone_window_rules"("zone_id", "weekday");

-- AddForeignKey
ALTER TABLE "public"."delivery_zone_window_rules" ADD CONSTRAINT "delivery_zone_window_rules_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "public"."delivery_zones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
