-- LES PIÈCES CITÉES D'UNE FACTURE : `invoice_reference`
-- (documentation/comptabilite/facturation/plan-bloc-invoicing.md, § 5.1, § 10, lot B3).
--
-- Une ligne par pièce citée (EN 16931 : BT-13, BT-16), à l'image
-- d'`invoice_order`, mais sans l'identifiant de commande : c'est la table que
-- le futur bloc `invoicing` possède et que le rendu lit. `invoice_order`
-- reste inchangée, lien métier de l'application.
--
-- ADDITIVE : une table neuve, recopiée d'`invoice_order` (rien n'est lu ni
-- converti ailleurs), deux déclencheurs neufs.
--
-- 1. La table, figée (`invoice_reference_immutable`, comme `invoice_order`).
-- 2. Le déclencheur de TRANSITION, différé : pendant la fenêtre de
--    déploiement, l'image en ligne écrit `invoice_order` sans
--    `invoice_reference` ; à la validation, la référence manquante est écrite
--    depuis la ligne d'`invoice_order`. La nouvelle image l'écrit elle-même
--    dans la même transaction : `ON CONFLICT DO NOTHING`, rien à faire. Il
--    est posé AVANT la recopie : une émission concurrente est couverte soit
--    par lui, soit par la recopie, jamais par aucun des deux. Retiré en B8.
-- 3. La recopie des lignes existantes.
--
-- Retour arrière : `prisma/rollback/20261203120000_les_pieces_citees_de_la_facture.sql`.

SET lock_timeout = '5s';

CREATE TABLE "public"."invoice_reference" (
    "invoice_id"              TEXT NOT NULL,
    "position"                INTEGER NOT NULL,
    "reference"               TEXT NOT NULL,
    "buyer_reference"         TEXT,
    "received_on"             DATE,
    "pretax_cents"            INTEGER,
    "despatch_advice_numbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "free_delivery"           JSONB,

    CONSTRAINT "invoice_reference_pkey" PRIMARY KEY ("invoice_id", "position"),
    CONSTRAINT "invoice_reference_position" CHECK ("position" >= 0),
    CONSTRAINT "invoice_reference_invoice_id_fkey" FOREIGN KEY ("invoice_id")
        REFERENCES "public"."invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE FUNCTION "public"."invoice_reference_immutable"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'invoice_reference_immutable: les pièces citées d''une facture ne se retouchent pas (%)', OLD."invoice_id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_reference_immutable"
    BEFORE UPDATE OR DELETE ON "public"."invoice_reference"
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_reference_immutable"();

-- La transition : écrit la référence d'un bon quand elle manque à la validation.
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

-- La recopie : une référence par bon déjà facturé, à son rang.
INSERT INTO "public"."invoice_reference" (
    "invoice_id", "position", "reference", "buyer_reference", "received_on",
    "pretax_cents", "despatch_advice_numbers", "free_delivery"
)
SELECT "invoice_id", "position", "order_number", "external_order_number", "received_on",
       "pretax_cents", "delivery_note_numbers", "free_delivery"
FROM "public"."invoice_order"
ON CONFLICT ("invoice_id", "position") DO NOTHING;

-- La garde : chaque bon a sa référence.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "public"."invoice_order" o
        LEFT JOIN "public"."invoice_reference" r
            ON r."invoice_id" = o."invoice_id" AND r."position" = o."position"
        WHERE r."invoice_id" IS NULL
    ) THEN
        RAISE EXCEPTION 'les_pieces_citees_de_la_facture: un bon facturé est resté sans référence — rien n''est appliqué';
    END IF;
END;
$$;
