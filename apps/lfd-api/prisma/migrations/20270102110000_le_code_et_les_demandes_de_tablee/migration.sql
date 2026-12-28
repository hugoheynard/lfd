-- LE CODE À PARTAGER, LES DEMANDES DE TABLÉE ET LE LIEN D'UN CONVIVE
-- (documentation/folie-event/plan-de-table.md, § 4 et § 10, lots T4 et T6).
--
-- Strictement ADDITIVE : deux tables vides, `guest_link_rev` à 0 sur les billets
-- émis (aucun lien n'existe avant elle) et `person_rev`, nul sur les célébrations
-- déjà saisies.
--
-- Retour arrière, dans une nouvelle migration : supprimer les deux tables et les
-- deux colonnes ; les codes partagés et les liens envoyés ne s'ouvrent plus.

ALTER TABLE "folie_event"."ticket" ADD COLUMN     "guest_link_rev" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "seating"."booking_celebration" ADD COLUMN     "person_rev" INTEGER;

CREATE TABLE "seating"."booking_code" (
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "booking_code_pkey" PRIMARY KEY ("subject_type","subject_id","booking_ref")
);

CREATE TABLE "seating"."party_request" (
    "id" TEXT NOT NULL,
    "subject_type" TEXT NOT NULL,
    "subject_id" TEXT NOT NULL,
    "booking_ref" TEXT NOT NULL,
    "target_booking_ref" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "outcome" TEXT NOT NULL DEFAULT 'pending',
    "decided_at" TIMESTAMPTZ(3),

    CONSTRAINT "party_request_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "booking_code_subject_type_subject_id_code_key" ON "seating"."booking_code"("subject_type", "subject_id", "code");

CREATE INDEX "party_request_subject_type_subject_id_idx" ON "seating"."party_request"("subject_type", "subject_id");

-- Une demande en attente au plus par réservation et sujet.
CREATE UNIQUE INDEX "party_request_one_pending"
  ON "seating"."party_request" ("subject_type", "subject_id", "booking_ref")
  WHERE "outcome" = 'pending';

ALTER TABLE "seating"."party_request"
  ADD CONSTRAINT "party_request_outcome_known" CHECK ("outcome" IN ('pending', 'accepted', 'declined')),
  ADD CONSTRAINT "party_request_decided" CHECK (("outcome" = 'pending') = ("decided_at" IS NULL)),
  ADD CONSTRAINT "party_request_not_itself" CHECK ("booking_ref" <> "target_booking_ref");
