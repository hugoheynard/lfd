-- RETOUR ARRIÈRE de 20261204140000_le_nettoyage_des_pieces_v1. MANUEL.
--
-- Rend l'exception de conversion à `invoice_immutable` (forme de
-- 20261203160000), retire le CHECK du corps v2 et repose le déclencheur de
-- transition (forme de 20261203120000). Utile seulement pour revenir à une
-- image qui écrit encore du v1 ou n'écrit pas `invoice_reference` : la
-- conversion devra alors se relancer avant de rejouer le nettoyage. Le geste
-- se décide avec Hugo.

-- 1. Le déclencheur de transition.
CREATE FUNCTION "public"."invoice_reference_from_order"() RETURNS trigger AS $$
BEGIN
    INSERT INTO "public"."invoice_reference" (
        "invoice_id", "position", "reference", "buyer_reference", "received_on",
        "pretax_cents", "despatch_advice_numbers", "free_delivery"
    ) VALUES (
        NEW."invoice_id", NEW."position", NEW."order_number", NEW."external_order_number",
        NEW."received_on", NEW."pretax_cents", NEW."delivery_note_numbers", NEW."free_delivery"
    )
    ON CONFLICT ("invoice_id", "position") DO NOTHING;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "invoice_reference_from_order"
    AFTER INSERT ON "public"."invoice_order"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_reference_from_order"();

-- 2. L'exception de conversion.
CREATE OR REPLACE FUNCTION "public"."invoice_immutable"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE'
        AND current_setting('lfd.invoice_body_conversion', true) = 'v1-to-v2'
        AND OLD."body_version" = 1 AND NEW."body_version" = 2
        AND (to_jsonb(NEW) - 'lines' - 'body_version')
            IS NOT DISTINCT FROM (to_jsonb(OLD) - 'lines' - 'body_version') THEN
        RETURN NEW;
    END IF;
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

-- 3. Le CHECK du corps v2.
ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_body_version_v2";
