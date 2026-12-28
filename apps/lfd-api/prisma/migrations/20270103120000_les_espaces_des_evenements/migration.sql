-- LES ESPACES : leur jauge, et où se tient chaque événement
-- (`documentation/folie-event/plan-des-salles.md`, lot S0).
--
-- ADDITIVE : une colonne facultative et une table neuve. Aucun événement n'a encore
-- d'espace, aucun espace n'a encore de jauge ; le maximum saisi sur le lieu reste en
-- vigueur tant qu'un de ses espaces n'a pas la sienne.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   DROP TABLE "folie_event"."space_choice";
--   ALTER TABLE "seating"."room" DROP COLUMN "max_attendance";
-- Il perd les jauges et les choix saisis.

ALTER TABLE "seating"."room"
  ADD COLUMN "max_attendance" INTEGER,
  ADD CONSTRAINT "room_max_attendance_positive" CHECK ("max_attendance" >= 1);

CREATE TABLE "folie_event"."space_choice" (
    "holder_type" TEXT NOT NULL,
    "holder_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "chosen" BOOLEAN NOT NULL,
    "space_ids" TEXT[],
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "space_choice_pkey" PRIMARY KEY ("holder_type","holder_id"),
    CONSTRAINT "space_choice_holder_known" CHECK ("holder_type" IN ('event', 'recurring_event')),
    CONSTRAINT "space_choice_none_when_following" CHECK ("chosen" OR cardinality("space_ids") = 0)
);
