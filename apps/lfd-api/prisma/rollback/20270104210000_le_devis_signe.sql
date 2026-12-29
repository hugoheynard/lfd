-- Retour arrière de `20270104210000_le_devis_signe`.
-- ⚠️ Perd le LIEN vers les exemplaires signés ; les fichiers restent au stockage,
-- sous `manual-quotes/<société>/<numéro>-signe-<id>`.
ALTER TABLE "public"."manual_quote"
    DROP CONSTRAINT "manual_quote_signed_not_draft",
    DROP CONSTRAINT "manual_quote_signed_whole",
    DROP COLUMN "signed_by_staff_id",
    DROP COLUMN "signed_received_at",
    DROP COLUMN "signed_content_type",
    DROP COLUMN "signed_file_name",
    DROP COLUMN "signed_key";
