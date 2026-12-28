-- LES ALLERGIES ET LES CÉLÉBRATIONS DU PLAN DE TABLE
-- (documentation/folie-event/plan-de-table.md, § 5, § 10 et § 11, lot T3).
--
-- Strictement ADDITIVE : deux tables vides, un droit, et `attendee_rev` à 0 sur
-- les billets déjà émis (aucune réponse d'allergie n'existe avant elle).
--
-- 🔴 `guest_allergies` porte des données de SANTÉ. AUCUN droit accordé ici :
-- `seating_allergies` s'accorde à l'écran, une fois le texte d'accord et les
-- durées validés par un juriste.
--
-- Retour arrière, dans une nouvelle migration : supprimer les deux tables et la
-- colonne ; les réponses et les célébrations saisies sont perdues.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'seating_allergies';

ALTER TABLE "folie_event"."ticket" ADD COLUMN     "attendee_rev" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "seating"."guest_allergies" (
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "guest_ref" TEXT NOT NULL,
    "person_rev" INTEGER NOT NULL,
    "answer" TEXT NOT NULL,
    "choices" JSONB NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "consent_version" TEXT NOT NULL,
    "answered_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "guest_allergies_pkey" PRIMARY KEY ("subject_type","subject_id","guest_ref")
);

CREATE TABLE "seating"."booking_celebration" (
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "guest_ref" TEXT,
    "surprise" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "booking_celebration_pkey" PRIMARY KEY ("subject_type","subject_id","booking_ref")
);

ALTER TABLE "seating"."guest_allergies"
  ADD CONSTRAINT "guest_allergies_answer_known" CHECK ("answer" IN ('none', 'declared')),
  -- « Aucune » ne porte rien ; « déclarée » porte au moins un choix ou une précision.
  ADD CONSTRAINT "guest_allergies_answer_consistent" CHECK (
    CASE WHEN "answer" = 'none'
         THEN "choices" = '[]'::jsonb AND "note" = ''
         ELSE "choices" <> '[]'::jsonb OR "note" <> ''
    END
  );

ALTER TABLE "seating"."booking_celebration"
  ADD CONSTRAINT "booking_celebration_kind_known" CHECK ("kind" IN ('birthday', 'wedding', 'other')),
  ADD CONSTRAINT "booking_celebration_other_noted" CHECK ("kind" <> 'other' OR "note" <> '');
