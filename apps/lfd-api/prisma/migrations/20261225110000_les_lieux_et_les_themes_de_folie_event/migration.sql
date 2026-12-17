-- LES LIEUX ET LES THÈMES DE FOLIE EVENT — lot E1.2
-- documentation/folie-event/plan-e1.md, § 5 et § 7.
--
-- Chacun appartient à UNE société, pour toujours. L'unicité sur
-- `(id, legal_entity_id)` sert aux clés composites des événements à venir :
-- un événement ne pourra pas prendre le lieu d'une autre société.
--
-- Rien ne se supprime : `status` dit « archivé ». `version` refuse un
-- enregistrement fait sur une fiche que quelqu'un a changée entre-temps.
-- `poster_url` est l'adresse de l'image à la médiathèque, sans clé étrangère.
--
-- ⚠️ Additive : deux tables neuves, vides. Au retour arrière, elles restent,
-- sans lecteur ; mais une affiche posée cesserait alors d'être comptée par la
-- médiathèque, et pourrait y être supprimée.

CREATE TYPE "folie_event"."programme_status" AS ENUM ('active', 'archived');

CREATE TABLE "folie_event"."venue" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "line2" TEXT NOT NULL,
    "postal_code" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country_code" TEXT NOT NULL,
    "max_attendance" INTEGER NOT NULL,
    "status" "folie_event"."programme_status" NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "venue_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "venue_name_filled" CHECK (btrim("name") <> ''),
    CONSTRAINT "venue_max_attendance_positive" CHECK ("max_attendance" > 0)
);

CREATE TABLE "folie_event"."theme" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "poster_url" TEXT,
    "text" JSONB,
    "status" "folie_event"."programme_status" NOT NULL DEFAULT 'active',
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "theme_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "theme_name_filled" CHECK (btrim("name") <> ''),
    CONSTRAINT "theme_poster_filled" CHECK ("poster_url" IS NULL OR btrim("poster_url") <> '')
);

CREATE UNIQUE INDEX "venue_id_legal_entity_id_key" ON "folie_event"."venue"("id", "legal_entity_id");
CREATE INDEX "venue_legal_entity_id_status_idx" ON "folie_event"."venue"("legal_entity_id", "status");

CREATE UNIQUE INDEX "theme_id_legal_entity_id_key" ON "folie_event"."theme"("id", "legal_entity_id");
CREATE INDEX "theme_legal_entity_id_status_idx" ON "folie_event"."theme"("legal_entity_id", "status");
CREATE INDEX "theme_poster_url_idx" ON "folie_event"."theme"("poster_url");

-- Un seul thème en service par nom et par société, sans regarder la casse.
CREATE UNIQUE INDEX "theme_name_in_service_key" ON "folie_event"."theme"("legal_entity_id", lower("name")) WHERE "status" = 'active';
