-- L'exemplaire signé par le client se joint au devis libre (demandé par Hugo le
-- 2026-12-29). Additif : cinq colonnes nullables, qui vont ensemble. Un devis
-- signé n'est plus un brouillon : le client l'a reçu.
ALTER TABLE "public"."manual_quote"
    ADD COLUMN "signed_key" TEXT,
    ADD COLUMN "signed_file_name" TEXT,
    ADD COLUMN "signed_content_type" TEXT,
    ADD COLUMN "signed_received_at" TIMESTAMPTZ(3),
    ADD COLUMN "signed_by_staff_id" TEXT,
    ADD CONSTRAINT "manual_quote_signed_whole"
        CHECK (num_nonnulls("signed_key", "signed_file_name", "signed_content_type",
                            "signed_received_at", "signed_by_staff_id") IN (0, 5)),
    ADD CONSTRAINT "manual_quote_signed_not_draft"
        CHECK ("signed_key" IS NULL OR "state" <> 'draft');
