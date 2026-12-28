-- LES RENDEZ-VOUS DE FOLIE EVENT — lot E1.5
-- documentation/folie-event/plan-e1.md, § 5.4, § 5.5 et § 7.
--
-- Le rendez-vous, les jours que l'équipe y a notés, la rotation de ses thèmes
-- et ses tarifs modèles. Sur l'événement : le rendez-vous et le jour qui l'ont
-- créé, la première retouche à la main, et la raison d'un jour écarté.
--
-- Un jour d'un rendez-vous n'a qu'UN événement (`event_recurring_event_id_origin_day_key`) :
-- c'est le filet sous le verrou que prennent tous les gestes du calendrier. Le
-- déclencheur `event_identity_kept` refuse désormais aussi de changer cette origine.
--
-- Comme pour l'événement, lieu et thème se citent AVEC la société.
--
-- ⚠️ Additive : des tables neuves, et quatre colonnes facultatives. La fonction
-- du déclencheur est remplacée par une version qui refuse tout ce que l'ancienne
-- refusait. Au retour arrière, tout reste, sans gêner une API qui ne crée que
-- des événements isolés.

CREATE TYPE "folie_event"."archive_reason" AS ENUM ('skipped', 'out_of_period');

CREATE TABLE "folie_event"."recurring_event" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "venue_id" TEXT NOT NULL,
    "title" JSONB NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "every_weeks" INTEGER NOT NULL,
    "start_time" TEXT NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "doors_minutes_before" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "opens_minutes_before" INTEGER,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "recurring_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recurring_event_period_ordered" CHECK ("ends_on" >= "starts_on"),
    CONSTRAINT "recurring_event_every_weeks_range" CHECK ("every_weeks" BETWEEN 1 AND 4),
    CONSTRAINT "recurring_event_start_time_shape" CHECK ("start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    CONSTRAINT "recurring_event_numbers" CHECK ("duration_minutes" > 0 AND "doors_minutes_before" >= 0 AND "capacity" > 0)
);

CREATE TABLE "folie_event"."recurring_event_day" (
    "recurring_event_id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "added" BOOLEAN NOT NULL,
    "skipped" BOOLEAN NOT NULL,
    "theme_id" TEXT,

    CONSTRAINT "recurring_event_day_pkey" PRIMARY KEY ("recurring_event_id", "day")
);

CREATE TABLE "folie_event"."recurring_event_theme" (
    "recurring_event_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "theme_id" TEXT NOT NULL,

    CONSTRAINT "recurring_event_theme_pkey" PRIMARY KEY ("recurring_event_id", "position")
);

CREATE TABLE "folie_event"."recurring_ticket_type" (
    "id" TEXT NOT NULL,
    "recurring_event_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" JSONB NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "quota" INTEGER,
    "max_per_order" INTEGER NOT NULL,
    "sales_open_minutes_before" INTEGER,
    "sales_close_minutes_before" INTEGER,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "recurring_ticket_type_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "recurring_ticket_type_price_not_negative" CHECK ("price_cents" >= 0),
    CONSTRAINT "recurring_ticket_type_quota_positive" CHECK ("quota" IS NULL OR "quota" > 0),
    CONSTRAINT "recurring_ticket_type_max_per_order_positive" CHECK ("max_per_order" > 0),
    CONSTRAINT "recurring_ticket_type_sales_ordered" CHECK ("sales_open_minutes_before" IS NULL OR "sales_close_minutes_before" IS NULL OR "sales_open_minutes_before" > "sales_close_minutes_before")
);

ALTER TABLE "folie_event"."event"
  ADD COLUMN "recurring_event_id" TEXT,
  ADD COLUMN "origin_day" DATE,
  ADD COLUMN "hand_edited_at" TIMESTAMPTZ(3),
  ADD COLUMN "archive_reason" "folie_event"."archive_reason";

ALTER TABLE "folie_event"."event"
  ADD CONSTRAINT "event_origin_whole" CHECK (("recurring_event_id" IS NULL) = ("origin_day" IS NULL)),
  ADD CONSTRAINT "event_hand_edited_from_origin" CHECK ("hand_edited_at" IS NULL OR "origin_day" IS NOT NULL),
  ADD CONSTRAINT "event_date_archived_with_reason" CHECK (("status" = 'archived' AND "origin_day" IS NOT NULL) = ("archive_reason" IS NOT NULL));

CREATE UNIQUE INDEX "event_recurring_event_id_origin_day_key" ON "folie_event"."event"("recurring_event_id", "origin_day");
CREATE UNIQUE INDEX "recurring_event_id_legal_entity_id_key" ON "folie_event"."recurring_event"("id", "legal_entity_id");
CREATE INDEX "recurring_event_legal_entity_id_idx" ON "folie_event"."recurring_event"("legal_entity_id");
CREATE INDEX "recurring_event_venue_id_idx" ON "folie_event"."recurring_event"("venue_id");
CREATE INDEX "recurring_event_day_theme_id_idx" ON "folie_event"."recurring_event_day"("theme_id");
CREATE INDEX "recurring_event_theme_theme_id_idx" ON "folie_event"."recurring_event_theme"("theme_id");
CREATE INDEX "recurring_ticket_type_recurring_event_id_idx" ON "folie_event"."recurring_ticket_type"("recurring_event_id");

ALTER TABLE "folie_event"."recurring_event" ADD CONSTRAINT "recurring_event_venue_id_legal_entity_id_fkey" FOREIGN KEY ("venue_id", "legal_entity_id") REFERENCES "folie_event"."venue"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."recurring_event_day" ADD CONSTRAINT "recurring_event_day_recurring_event_id_legal_entity_id_fkey" FOREIGN KEY ("recurring_event_id", "legal_entity_id") REFERENCES "folie_event"."recurring_event"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."recurring_event_day" ADD CONSTRAINT "recurring_event_day_theme_id_legal_entity_id_fkey" FOREIGN KEY ("theme_id", "legal_entity_id") REFERENCES "folie_event"."theme"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."recurring_event_theme" ADD CONSTRAINT "recurring_event_theme_recurring_event_id_legal_entity_id_fkey" FOREIGN KEY ("recurring_event_id", "legal_entity_id") REFERENCES "folie_event"."recurring_event"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."recurring_event_theme" ADD CONSTRAINT "recurring_event_theme_theme_id_legal_entity_id_fkey" FOREIGN KEY ("theme_id", "legal_entity_id") REFERENCES "folie_event"."theme"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."recurring_ticket_type" ADD CONSTRAINT "recurring_ticket_type_recurring_event_id_fkey" FOREIGN KEY ("recurring_event_id") REFERENCES "folie_event"."recurring_event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."event" ADD CONSTRAINT "event_recurring_event_id_legal_entity_id_fkey" FOREIGN KEY ("recurring_event_id", "legal_entity_id") REFERENCES "folie_event"."recurring_event"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE OR REPLACE FUNCTION "folie_event"."event_identity_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.event : l''événement % ne se supprime pas, il s''archive ou s''annule.', OLD."number";
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."number" <> OLD."number" OR NEW."legal_entity_id" <> OLD."legal_entity_id" THEN
    RAISE EXCEPTION 'folie_event.event : le numéro et la société de % ne changent jamais.', OLD."number";
  END IF;
  IF NEW."recurring_event_id" IS DISTINCT FROM OLD."recurring_event_id" OR NEW."origin_day" IS DISTINCT FROM OLD."origin_day" THEN
    RAISE EXCEPTION 'folie_event.event : le rendez-vous et le jour qui ont créé % ne changent jamais.', OLD."number";
  END IF;
  RETURN NEW;
END;
$$;
