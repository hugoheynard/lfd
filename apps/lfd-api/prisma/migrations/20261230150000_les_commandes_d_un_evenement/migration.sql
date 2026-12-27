-- Plusieurs jours, plusieurs commandes, le type et le devis d'un événement
-- (documentation/evenements/les-evenements.md, § 2, § 8 et § 9).
--
-- ADDITIVE : quatre colonnes nullables sans défaut et une table neuve. Aucune
-- ligne existante n'est réécrite :
--   · `event.end_date` nul = un événement d'un seul jour, `event_date` ;
--   · `function_sheet.service_day` nul = le premier jour de l'événement ;
--   · `event.kind` nul = personne n'a encore dit s'il est interne ou pour un client ;
--   · `event.quote_id` nul = aucun devis rattaché.
-- Le code d'avant ne lit ni n'écrit ces colonnes : il continue de déplacer un
-- événement d'un jour, et ses fiches le suivent.

ALTER TABLE "events"."event" ADD COLUMN "end_date" DATE;

-- Strictement après : un événement d'un jour garde `end_date` nul.
ALTER TABLE "events"."event"
  ADD CONSTRAINT "event_end_after_start"
  CHECK ("end_date" IS NULL OR "end_date" > "event_date");

ALTER TABLE "events"."event" ADD COLUMN "kind" TEXT;
ALTER TABLE "events"."event"
  ADD CONSTRAINT "event_kind_known" CHECK ("kind" IS NULL OR "kind" IN ('internal', 'customer'));

-- Un identifiant opaque de la comptabilité, sans clé étrangère. Un devis ne
-- couvre qu'un événement, et un événement interne n'en a pas.
ALTER TABLE "events"."event" ADD COLUMN "quote_id" TEXT;
ALTER TABLE "events"."event"
  ADD CONSTRAINT "event_internal_without_quote"
  CHECK ("quote_id" IS NULL OR "kind" IS NULL OR "kind" <> 'internal');
CREATE UNIQUE INDEX "event_quote_id_key" ON "events"."event" ("quote_id");

ALTER TABLE "events"."function_sheet" ADD COLUMN "service_day" DATE;

CREATE INDEX "function_sheet_service_day_idx" ON "events"."function_sheet" ("service_day");

CREATE TABLE "events"."event_order" (
  "id"                TEXT PRIMARY KEY,
  "event_id"          TEXT NOT NULL,
  "name"              TEXT NOT NULL,
  "service_day"       DATE NOT NULL,
  -- `HH:MM`, l'heure de Paris souhaitée ; nulle tant qu'elle n'est pas connue.
  "service_time"      TEXT,
  "method"            TEXT NOT NULL,
  "pickup_address_id" TEXT,
  "pickup_name"       TEXT,
  "delivery_address"  JSONB,
  "created_by"        TEXT NOT NULL,
  "created_at"        TIMESTAMPTZ(6) NOT NULL,
  "updated_by"        TEXT NOT NULL,
  "updated_at"        TIMESTAMPTZ(6) NOT NULL,
  "archived_at"       TIMESTAMPTZ(6),
  CONSTRAINT "event_order_event_id_fkey"
    FOREIGN KEY ("event_id") REFERENCES "events"."event" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "event_order_name_present" CHECK (btrim("name") <> ''),
  CONSTRAINT "event_order_time_shape"
    CHECK ("service_time" IS NULL OR "service_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- Le retrait OU la livraison, jamais les deux ni aucun des deux. ⚠️ Un CHECK
  -- qui vaut NULL passe : chaque branche dit `IS NOT NULL` avant de lire.
  CONSTRAINT "event_order_fulfillment_shape" CHECK (
    ("method" = 'pickup'
      AND "pickup_address_id" IS NOT NULL
      AND "pickup_name" IS NOT NULL
      AND "delivery_address" IS NULL)
    OR
    ("method" = 'delivery'
      AND "delivery_address" IS NOT NULL
      AND jsonb_typeof("delivery_address") = 'object'
      AND "pickup_address_id" IS NULL
      AND "pickup_name" IS NULL)
  )
);

CREATE INDEX "event_order_event_id_idx" ON "events"."event_order" ("event_id");
