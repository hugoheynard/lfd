-- LES CRÉNEAUX DES ÉVÉNEMENTS RÉCURRENTS DE FOLIE EVENTS
-- documentation/folie-event/creneaux.md
--
-- Un récurrent ne connaissait qu'un jour et une heure. Il porte des créneaux : des
-- jours de la semaine, une heure, une durée, des places et leurs thèmes. Ses jours
-- notés, sa rotation et ses dates citent le créneau.
--
-- Reprise : chaque récurrent reçoit UN créneau, de même identifiant que lui, au jour
-- de semaine de son début. Rien ne se perd : l'heure, la durée, les portes et les
-- places passent du récurrent à ce créneau, puis leurs colonnes tombent.
--
-- ⚠️ Pas de retour arrière sans reprise. Aucune table de `folie_event` n'est sur `dev`
-- ni sur `main` (vérifié le 2026-12-24) : seules des bases de développement la jouent.

CREATE TABLE "folie_event"."recurring_slot" (
    "id" TEXT NOT NULL,
    "recurring_event_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "weekdays" INTEGER[],
    "start_time" TEXT NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "doors_minutes_before" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "recurring_slot_pkey" PRIMARY KEY ("id"),
    -- `cardinality`, pas `array_length` : lui rend NULL sur un tableau vide, et le laisserait passer.
    CONSTRAINT "recurring_slot_weekdays_known" CHECK ("weekdays" IS NOT NULL AND cardinality("weekdays") > 0 AND "weekdays" <@ ARRAY[1, 2, 3, 4, 5, 6, 7]),
    CONSTRAINT "recurring_slot_start_time_shape" CHECK ("start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT "recurring_slot_numbers" CHECK ("duration_minutes" > 0 AND "doors_minutes_before" >= 0 AND "capacity" > 0)
);

CREATE UNIQUE INDEX "recurring_slot_id_recurring_event_id_key" ON "folie_event"."recurring_slot"("id", "recurring_event_id");
CREATE INDEX "recurring_slot_recurring_event_id_idx" ON "folie_event"."recurring_slot"("recurring_event_id");
ALTER TABLE "folie_event"."recurring_slot" ADD CONSTRAINT "recurring_slot_recurring_event_id_legal_entity_id_fkey" FOREIGN KEY ("recurring_event_id", "legal_entity_id") REFERENCES "folie_event"."recurring_event"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

INSERT INTO "folie_event"."recurring_slot" ("id", "recurring_event_id", "legal_entity_id", "position", "weekdays", "start_time", "duration_minutes", "doors_minutes_before", "capacity")
SELECT "id", "id", "legal_entity_id", 0, ARRAY[EXTRACT(ISODOW FROM "starts_on")::int], "start_time", "duration_minutes", "doors_minutes_before", "capacity"
FROM "folie_event"."recurring_event";

-- Les jours notés : un par créneau et par jour.
ALTER TABLE "folie_event"."recurring_event_day" ADD COLUMN "slot_id" TEXT;
UPDATE "folie_event"."recurring_event_day" SET "slot_id" = "recurring_event_id";
ALTER TABLE "folie_event"."recurring_event_day"
  ALTER COLUMN "slot_id" SET NOT NULL,
  DROP CONSTRAINT "recurring_event_day_pkey",
  ADD CONSTRAINT "recurring_event_day_pkey" PRIMARY KEY ("slot_id", "day");
CREATE INDEX "recurring_event_day_recurring_event_id_idx" ON "folie_event"."recurring_event_day"("recurring_event_id");
ALTER TABLE "folie_event"."recurring_event_day" ADD CONSTRAINT "recurring_event_day_slot_id_recurring_event_id_fkey" FOREIGN KEY ("slot_id", "recurring_event_id") REFERENCES "folie_event"."recurring_slot"("id", "recurring_event_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- La rotation : une par créneau.
ALTER TABLE "folie_event"."recurring_event_theme" ADD COLUMN "slot_id" TEXT;
UPDATE "folie_event"."recurring_event_theme" SET "slot_id" = "recurring_event_id";
ALTER TABLE "folie_event"."recurring_event_theme"
  ALTER COLUMN "slot_id" SET NOT NULL,
  DROP CONSTRAINT "recurring_event_theme_pkey",
  ADD CONSTRAINT "recurring_event_theme_pkey" PRIMARY KEY ("slot_id", "position");
CREATE INDEX "recurring_event_theme_recurring_event_id_idx" ON "folie_event"."recurring_event_theme"("recurring_event_id");
ALTER TABLE "folie_event"."recurring_event_theme" ADD CONSTRAINT "recurring_event_theme_slot_id_recurring_event_id_fkey" FOREIGN KEY ("slot_id", "recurring_event_id") REFERENCES "folie_event"."recurring_slot"("id", "recurring_event_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Les dates : un jour d'un CRÉNEAU n'a qu'un événement.
ALTER TABLE "folie_event"."event" ADD COLUMN "origin_slot_id" TEXT;
UPDATE "folie_event"."event" SET "origin_slot_id" = "recurring_event_id" WHERE "recurring_event_id" IS NOT NULL;
ALTER TABLE "folie_event"."event"
  DROP CONSTRAINT "event_origin_whole",
  ADD CONSTRAINT "event_origin_whole" CHECK (num_nulls("recurring_event_id", "origin_slot_id", "origin_day") IN (0, 3));
DROP INDEX "folie_event"."event_recurring_event_id_origin_day_key";
CREATE UNIQUE INDEX "event_origin_slot_id_origin_day_key" ON "folie_event"."event"("origin_slot_id", "origin_day");
CREATE INDEX "event_recurring_event_id_idx" ON "folie_event"."event"("recurring_event_id");
ALTER TABLE "folie_event"."event" ADD CONSTRAINT "event_origin_slot_id_recurring_event_id_fkey" FOREIGN KEY ("origin_slot_id", "recurring_event_id") REFERENCES "folie_event"."recurring_slot"("id", "recurring_event_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "folie_event"."recurring_event"
  DROP CONSTRAINT "recurring_event_start_time_shape",
  DROP CONSTRAINT "recurring_event_numbers",
  DROP COLUMN "start_time",
  DROP COLUMN "duration_minutes",
  DROP COLUMN "doors_minutes_before",
  DROP COLUMN "capacity";

-- Le créneau rejoint ce qui ne change jamais. Tout ce que l'ancienne refusait l'est encore.
CREATE OR REPLACE FUNCTION "folie_event"."event_identity_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.event : l''événement % ne se supprime pas, il s''archive ou s''annule.', OLD."number";
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."number" <> OLD."number" OR NEW."legal_entity_id" <> OLD."legal_entity_id" THEN
    RAISE EXCEPTION 'folie_event.event : le numéro et la société de % ne changent jamais.', OLD."number";
  END IF;
  IF NEW."recurring_event_id" IS DISTINCT FROM OLD."recurring_event_id" OR NEW."origin_slot_id" IS DISTINCT FROM OLD."origin_slot_id" OR NEW."origin_day" IS DISTINCT FROM OLD."origin_day" THEN
    RAISE EXCEPTION 'folie_event.event : le rendez-vous, le créneau et le jour qui ont créé % ne changent jamais.', OLD."number";
  END IF;
  RETURN NEW;
END;
$$;
