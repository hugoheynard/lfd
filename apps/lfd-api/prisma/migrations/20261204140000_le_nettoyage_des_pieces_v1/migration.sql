-- LE NETTOYAGE DES PIÈCES V1 (B8)
-- (documentation/comptabilite/facturation/le-bloc-invoicing.md, § 9.1, quatrième temps).
--
-- Se joue APRÈS la conversion (back-office, Comptabilité › Conversion des
-- factures, faite en production le 2026-12-04) : il ne reste alors que des
-- pièces au corps v2, et plus rien n'écrit `invoice_order` sans
-- `invoice_reference`.
--
-- 1. La garde : s'il reste une pièce `body_version = 1`, rien n'est appliqué.
-- 2. `CHECK (body_version = 2)` : une pièce v1 ne s'écrit plus.
-- 3. `invoice_immutable` stricte : l'exception de conversion est retirée, les
--    tests restent mot pour mot ceux de 20261203160000.
-- 4. Le déclencheur de transition `invoice_reference_from_order`
--    (20261203120000) et sa fonction sont retirés : l'émission écrit
--    elle-même ses pièces citées.
--
-- Le journal `invoice_body_conversion` reste : c'est la trace de ce qui a été
-- fait à chaque pièce convertie. La table `invoice_v1_conversion_run` reste
-- aussi, inerte : plus rien ne l'écrit.
--
-- Retour arrière : `prisma/rollback/20261204140000_le_nettoyage_des_pieces_v1.sql`.

SET lock_timeout = '5s';

DO $$
DECLARE
    remaining INTEGER;
BEGIN
    SELECT count(*) INTO remaining FROM "public"."invoice" WHERE "body_version" = 1;
    IF remaining > 0 THEN
        RAISE EXCEPTION 'le_nettoyage_des_pieces_v1: % pièce(s) portent encore le corps v1 — les convertir d''abord depuis le back-office, Comptabilité › Conversion des factures (image d''avant ce nettoyage) ; rien n''est appliqué', remaining;
    END IF;
END;
$$;

ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_body_version_v2" CHECK ("body_version" = 2);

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

DROP TRIGGER "invoice_reference_from_order" ON "public"."invoice_order";
DROP FUNCTION "public"."invoice_reference_from_order"();
