-- LA CONVERSION DES PIÈCES V1, UNE FOIS
-- (documentation/comptabilite/facturation/plan-bloc-invoicing.md, § 5.3, § 10,
-- second déploiement, lot B4b).
--
-- La facture légale est le PDF archivé ; les colonnes de corps d'`invoice`
-- sont la copie qui sert à le rendre. `pnpm tool invoicing:convert-v1 --apply`
-- réécrit une fois le corps des pièces v1 en v2, chaque pièce prouvée contre
-- son document, sur ordre de Hugo.
--
-- ADDITIVE : une table neuve, et `invoice_immutable` remplacée par une
-- version qui admet UN geste de plus, avant ses tests d'aujourd'hui, qui
-- restent mot pour mot.
--
-- 1. `invoice_body_conversion` : le journal de conversion, une ligne par
--    pièce convertie — son niveau de preuve (`sha`, `contenu`,
--    `sans_document`), les empreintes comparées, les images différentes,
--    l'instant. Aucun auteur : aucune donnée personnelle. Registre d'ajouts.
--    Sa clé étrangère vise `invoice`, interne au futur bloc `invoicing`.
-- 2. L'exception d'`invoice_immutable` : une mise à jour passe si, et
--    seulement si, la transaction a posé
--    `SET LOCAL lfd.invoice_body_conversion = 'v1-to-v2'`, la pièce passe du
--    corps 1 au corps 2, et rien d'autre que `lines` et `body_version` ne
--    change — document compris. `lines` est la seule colonne dont le corps
--    v2 change la forme (constaté en B4a) : `seller` et `buyer` restent
--    gelés. Le nom du réglage n'apparaît qu'ici et dans l'outil
--    (`legacy-v1/conversion/`), qu'aucun module servi ne branche.
--
-- Le nettoyage (B8) rend à `invoice_immutable` sa forme stricte et garde le
-- journal.
--
-- Retour arrière : `prisma/rollback/20261203160000_la_conversion_des_pieces_v1.sql`.

SET lock_timeout = '5s';

CREATE TABLE "public"."invoice_body_conversion" (
    "invoice_id"       TEXT NOT NULL,
    "proof_level"      TEXT NOT NULL,
    "archived_sha256"  TEXT,
    "rendered_sha256"  TEXT,
    "differing_images" INTEGER NOT NULL,
    "converted_at"     TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_body_conversion_pkey" PRIMARY KEY ("invoice_id"),
    CONSTRAINT "invoice_body_conversion_level_known"
        CHECK ("proof_level" IN ('sha', 'contenu', 'sans_document')),
    -- Prouvée : les deux empreintes ; sans document : aucune, aucune image.
    CONSTRAINT "invoice_body_conversion_proof_consistent" CHECK (
        ("proof_level" = 'sans_document'
            AND "archived_sha256" IS NULL AND "rendered_sha256" IS NULL
            AND "differing_images" = 0)
        OR ("proof_level" = 'sha'
            AND "archived_sha256" IS NOT NULL AND "rendered_sha256" = "archived_sha256"
            AND "differing_images" = 0)
        OR ("proof_level" = 'contenu'
            AND "archived_sha256" IS NOT NULL AND "rendered_sha256" IS NOT NULL
            AND "differing_images" >= 0)
    ),
    CONSTRAINT "invoice_body_conversion_invoice_id_fkey" FOREIGN KEY ("invoice_id")
        REFERENCES "public"."invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE FUNCTION "public"."invoice_body_conversion_append_only"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'invoice_body_conversion_append_only: la conversion de la pièce % est écrite, elle ne se modifie ni ne s''efface', OLD."invoice_id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_body_conversion_append_only"
    BEFORE UPDATE OR DELETE ON "public"."invoice_body_conversion"
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_body_conversion_append_only"();

CREATE OR REPLACE FUNCTION "public"."invoice_immutable"() RETURNS trigger AS $$
BEGIN
    -- L'exception de conversion, unique : le corps v1 devient v2, rien d'autre.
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
