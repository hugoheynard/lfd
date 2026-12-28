-- LES ÉVÉNEMENTS DE FOLIE EVENT — lot E1.3
-- documentation/folie-event/plan-e1.md, § 5 et § 7.
--
-- L'événement, ses séances, ses tarifs, ses adresses de page, et le compteur
-- de ses numéros.
--
-- Le lieu et le thème se citent AVEC la société : une clé composite refuse
-- qu'un événement prenne le lieu d'une autre. Elle ne s'applique pas quand la
-- référence est nulle, et c'est voulu : un brouillon peut n'avoir ni l'un ni
-- l'autre.
--
-- Rien ne se supprime. Un déclencheur refuse tout `DELETE` d'événement, et tout
-- changement de son numéro ou de sa société. Les séances et les tarifs retirés
-- portent `archived_at` : des billets pointeront dessus. Une adresse donnée
-- reste à son événement pour toujours.
--
-- ⚠️ Additive : des tables neuves, vides. Au retour arrière, elles restent,
-- sans lecteur ; une affiche posée cesserait alors d'être comptée par la
-- médiathèque, et pourrait y être supprimée.

CREATE TYPE "folie_event"."event_status" AS ENUM ('draft', 'published', 'paused', 'cancelled', 'archived');

CREATE TABLE "folie_event"."event" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "title" JSONB NOT NULL,
    "text" JSONB,
    "poster_url" TEXT,
    "opens_at" TIMESTAMPTZ(3),
    "venue_id" TEXT,
    "theme_id" TEXT,
    "status" "folie_event"."event_status" NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_number_shape" CHECK ("number" ~ '^EV-[0-9]{4}-[0-9]{4,}$'),
    CONSTRAINT "event_poster_filled" CHECK ("poster_url" IS NULL OR btrim("poster_url") <> '')
);

CREATE TABLE "folie_event"."event_slug" (
    "slug" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "is_current" BOOLEAN NOT NULL,

    CONSTRAINT "event_slug_pkey" PRIMARY KEY ("slug")
);

CREATE TABLE "folie_event"."session" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "doors_at" TIMESTAMPTZ(3) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "capacity" INTEGER NOT NULL,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "session_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "session_ordered" CHECK ("doors_at" <= "starts_at" AND "starts_at" < "ends_at"),
    CONSTRAINT "session_capacity_positive" CHECK ("capacity" > 0)
);

CREATE TABLE "folie_event"."ticket_type" (
    "id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" JSONB NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "quota" INTEGER,
    "max_per_order" INTEGER NOT NULL,
    "sales_open_at" TIMESTAMPTZ(3),
    "sales_close_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "ticket_type_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ticket_type_price_not_negative" CHECK ("price_cents" >= 0),
    CONSTRAINT "ticket_type_quota_positive" CHECK ("quota" IS NULL OR "quota" > 0),
    CONSTRAINT "ticket_type_max_per_order_positive" CHECK ("max_per_order" > 0),
    CONSTRAINT "ticket_type_sales_ordered" CHECK ("sales_open_at" IS NULL OR "sales_close_at" IS NULL OR "sales_open_at" < "sales_close_at")
);

CREATE TABLE "folie_event"."event_number_counter" (
    "year" INTEGER NOT NULL,
    "last_rank" INTEGER NOT NULL,

    CONSTRAINT "event_number_counter_pkey" PRIMARY KEY ("year"),
    CONSTRAINT "event_number_counter_positive" CHECK ("last_rank" > 0)
);

CREATE UNIQUE INDEX "event_number_key" ON "folie_event"."event"("number");
CREATE INDEX "event_legal_entity_id_status_idx" ON "folie_event"."event"("legal_entity_id", "status");
CREATE INDEX "event_poster_url_idx" ON "folie_event"."event"("poster_url");
CREATE INDEX "event_venue_id_idx" ON "folie_event"."event"("venue_id");
CREATE INDEX "event_theme_id_idx" ON "folie_event"."event"("theme_id");
CREATE INDEX "event_slug_event_id_idx" ON "folie_event"."event_slug"("event_id");
CREATE INDEX "session_event_id_idx" ON "folie_event"."session"("event_id");
CREATE INDEX "session_starts_at_idx" ON "folie_event"."session"("starts_at");
CREATE INDEX "ticket_type_event_id_idx" ON "folie_event"."ticket_type"("event_id");

-- Une seule adresse courante par événement.
CREATE UNIQUE INDEX "event_slug_current_key" ON "folie_event"."event_slug"("event_id") WHERE "is_current";

ALTER TABLE "folie_event"."event" ADD CONSTRAINT "event_venue_id_legal_entity_id_fkey" FOREIGN KEY ("venue_id", "legal_entity_id") REFERENCES "folie_event"."venue"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."event" ADD CONSTRAINT "event_theme_id_legal_entity_id_fkey" FOREIGN KEY ("theme_id", "legal_entity_id") REFERENCES "folie_event"."theme"("id", "legal_entity_id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."event_slug" ADD CONSTRAINT "event_slug_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "folie_event"."event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."session" ADD CONSTRAINT "session_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "folie_event"."event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."ticket_type" ADD CONSTRAINT "ticket_type_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "folie_event"."event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "folie_event"."event_identity_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.event : l''événement % ne se supprime pas, il s''archive ou s''annule.', OLD."number";
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."number" <> OLD."number" OR NEW."legal_entity_id" <> OLD."legal_entity_id" THEN
    RAISE EXCEPTION 'folie_event.event : le numéro et la société de % ne changent jamais.', OLD."number";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "event_identity_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."event"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."event_identity_kept"();
