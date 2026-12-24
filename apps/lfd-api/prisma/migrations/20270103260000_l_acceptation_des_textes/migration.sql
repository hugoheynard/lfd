-- Quel texte a été accepté, et quand (documentation/legal/les-textes-legaux.md).
-- Additif : ce qui existe n'a rien accepté, et le dit par des colonnes nulles.
-- La version vit dans un autre schéma : un identifiant opaque, sans clé étrangère.

ALTER TABLE "folie_event"."selection"
  ADD COLUMN "terms_version_id" TEXT,
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD COLUMN "terms_entry" JSONB,
  ADD CONSTRAINT "selection_terms_whole" CHECK (
    num_nulls("terms_version_id", "terms_accepted_at", "terms_entry") IN (0, 3)
  );

ALTER TABLE "folie_event"."purchase"
  ADD COLUMN "terms_version_id" TEXT,
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD COLUMN "terms_entry" JSONB,
  ADD CONSTRAINT "purchase_terms_whole" CHECK (
    num_nulls("terms_version_id", "terms_accepted_at", "terms_entry") IN (0, 3)
  );

ALTER TABLE "folie_event"."registration"
  ADD COLUMN "terms_version_id" TEXT,
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "registration_terms_whole" CHECK (
    ("terms_version_id" IS NULL) = ("terms_accepted_at" IS NULL)
  );

ALTER TABLE "folie_event"."offer_link_claim"
  ADD COLUMN "terms_version_id" TEXT,
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "offer_link_claim_terms_whole" CHECK (
    ("terms_version_id" IS NULL) = ("terms_accepted_at" IS NULL)
  );

ALTER TABLE "folie_event"."ticket_transfer"
  ADD COLUMN "terms_version_id" TEXT,
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "ticket_transfer_terms_whole" CHECK (
    ("terms_version_id" IS NULL) = ("terms_accepted_at" IS NULL)
  );

ALTER TABLE "folie_event"."resale_listing"
  ADD COLUMN "terms_version_id" TEXT,
  ADD COLUMN "terms_accepted_at" TIMESTAMPTZ(3),
  ADD CONSTRAINT "resale_listing_terms_whole" CHECK (
    ("terms_version_id" IS NULL) = ("terms_accepted_at" IS NULL)
  );
