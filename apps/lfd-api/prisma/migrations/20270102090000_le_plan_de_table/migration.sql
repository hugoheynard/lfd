-- LE PLAN DE TABLE — un schéma à part, `seating`
-- (documentation/folie-event/plan-de-table.md, § 9 et § 10, lots T1 et T2).
--
-- Strictement ADDITIVE : un schéma neuf, six tables vides, un droit. Aucune clé
-- étrangère n'entre ni ne sort du schéma.
--
-- 🔴 AUCUN droit accordé ici : `seating_plans` s'accorde à l'écran
-- (`/admin/staff-roles`), une fois ce déploiement stable.
--
-- Retour arrière, dans une nouvelle migration : `DROP SCHEMA "seating" CASCADE`,
-- qui perd les salles et les plans dessinés. La valeur d'enum reste, sans effet ;
-- la retirer des rôles à l'écran avant de revenir à une API plus ancienne.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'seating_plans';

CREATE SCHEMA "seating";

CREATE TABLE "seating"."room" (
    "id" TEXT NOT NULL,
    "place_type" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "width_cm" INTEGER NOT NULL,
    "length_cm" INTEGER NOT NULL,
    "tables" JSONB NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "room_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "seating"."plan" (
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "width_cm" INTEGER NOT NULL,
    "length_cm" INTEGER NOT NULL,
    "seated_category_ids" TEXT[],
    "serves_meal" BOOLEAN NOT NULL DEFAULT false,
    "guest_deadline_hours" INTEGER NOT NULL DEFAULT 48,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "plan_pkey" PRIMARY KEY ("subject_type","subject_id")
);

CREATE TABLE "seating"."dining_table" (
    "id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "shape" TEXT NOT NULL,
    "x_cm" INTEGER NOT NULL,
    "y_cm" INTEGER NOT NULL,
    "width_cm" INTEGER NOT NULL,
    "length_cm" INTEGER NOT NULL,
    "rotation_deg" INTEGER NOT NULL DEFAULT 0,
    "seats" INTEGER NOT NULL,

    CONSTRAINT "dining_table_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "seating"."seat_assignment" (
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "guest_ref" TEXT NOT NULL,
    "table_id" TEXT NOT NULL,
    "seat_number" INTEGER NOT NULL,

    CONSTRAINT "seat_assignment_pkey" PRIMARY KEY ("subject_type","subject_id","guest_ref")
);

CREATE TABLE "seating"."party" (
    "id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "party_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "seating"."party_booking" (
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "party_id" TEXT NOT NULL,

    CONSTRAINT "party_booking_pkey" PRIMARY KEY ("subject_type","subject_id","booking_ref")
);

CREATE INDEX "room_place_type_place_id_idx" ON "seating"."room"("place_type", "place_id");

CREATE UNIQUE INDEX "dining_table_id_subject_type_subject_id_key" ON "seating"."dining_table"("id", "subject_type", "subject_id");

CREATE UNIQUE INDEX "dining_table_subject_type_subject_id_number_key" ON "seating"."dining_table"("subject_type", "subject_id", "number");

CREATE UNIQUE INDEX "seat_assignment_table_id_seat_number_key" ON "seating"."seat_assignment"("table_id", "seat_number");

CREATE INDEX "party_subject_type_subject_id_idx" ON "seating"."party"("subject_type", "subject_id");

CREATE UNIQUE INDEX "party_id_subject_type_subject_id_key" ON "seating"."party"("id", "subject_type", "subject_id");

CREATE INDEX "party_booking_party_id_idx" ON "seating"."party_booking"("party_id");

ALTER TABLE "seating"."dining_table" ADD CONSTRAINT "dining_table_subject_type_subject_id_fkey" FOREIGN KEY ("subject_type", "subject_id") REFERENCES "seating"."plan"("subject_type", "subject_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "seating"."seat_assignment" ADD CONSTRAINT "seat_assignment_table_id_subject_type_subject_id_fkey" FOREIGN KEY ("table_id", "subject_type", "subject_id") REFERENCES "seating"."dining_table"("id", "subject_type", "subject_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "seating"."party" ADD CONSTRAINT "party_subject_type_subject_id_fkey" FOREIGN KEY ("subject_type", "subject_id") REFERENCES "seating"."plan"("subject_type", "subject_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "seating"."party_booking" ADD CONSTRAINT "party_booking_party_id_subject_type_subject_id_fkey" FOREIGN KEY ("party_id", "subject_type", "subject_id") REFERENCES "seating"."party"("id", "subject_type", "subject_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Ce qu'un entier ne dit pas de lui-même. Les bornes hautes sont au domaine.
ALTER TABLE "seating"."room"
  ADD CONSTRAINT "room_dimensions_positive" CHECK ("width_cm" > 0 AND "length_cm" > 0);

ALTER TABLE "seating"."plan"
  ADD CONSTRAINT "plan_dimensions_positive" CHECK ("width_cm" > 0 AND "length_cm" > 0),
  ADD CONSTRAINT "plan_guest_deadline_positive" CHECK ("guest_deadline_hours" >= 0);

ALTER TABLE "seating"."dining_table"
  ADD CONSTRAINT "dining_table_shape_known" CHECK ("shape" IN ('round', 'rectangle')),
  ADD CONSTRAINT "dining_table_number_positive" CHECK ("number" >= 1),
  ADD CONSTRAINT "dining_table_seats_positive" CHECK ("seats" >= 1),
  ADD CONSTRAINT "dining_table_size_positive" CHECK ("width_cm" > 0 AND "length_cm" > 0);

ALTER TABLE "seating"."seat_assignment"
  ADD CONSTRAINT "seat_assignment_seat_positive" CHECK ("seat_number" >= 1);
