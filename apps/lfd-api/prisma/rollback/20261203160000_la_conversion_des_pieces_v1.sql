-- RETOUR ARRIÈRE de 20261203160000_la_conversion_des_pieces_v1.
--
-- Rend à `invoice_immutable` sa forme d'avant (celle de
-- 20261008190000_la_facture_emise) et retire le journal de conversion. À ne
-- jouer que si AUCUNE pièce n'a été convertie : une pièce v2 convertie le
-- reste, et le journal est la seule trace de ce qui lui a été fait. Le geste
-- se décide avec Hugo.

CREATE OR REPLACE FUNCTION "public"."invoice_immutable"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'invoice_immutable: la facture % ne se supprime pas, elle se compense par un avoir', OLD."number";
    END IF;
    IF OLD."document_key" IS NOT NULL
        OR NEW."document_key" IS NULL OR NEW."document_sha256" IS NULL
        OR (to_jsonb(NEW) - 'document_key' - 'document_sha256')
            IS DISTINCT FROM (to_jsonb(OLD) - 'document_key' - 'document_sha256') THEN
        RAISE EXCEPTION 'invoice_immutable: la facture % ne change pas ; seul son document s''attache, une fois', OLD."number";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER "invoice_body_conversion_append_only" ON "public"."invoice_body_conversion";
DROP TABLE "public"."invoice_body_conversion";
DROP FUNCTION "public"."invoice_body_conversion_append_only"();
