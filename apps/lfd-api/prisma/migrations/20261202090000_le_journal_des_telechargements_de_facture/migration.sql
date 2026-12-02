-- DEUX REGISTRES D'AJOUTS DU RÉCAP DES FACTURES : les téléchargements du PDF,
-- et les déclarations de règlement (plus bas).
--
-- LE JOURNAL DES TÉLÉCHARGEMENTS DE FACTURE — qui, au staff, a téléchargé le
-- PDF d'une pièce, et quand (le récap des factures de la comptabilité).
--
-- Un REGISTRE D'AJOUTS : une ligne par téléchargement, jamais modifiée ni
-- effacée (déclencheur `invoice_document_download_append_only`). Sans clé
-- étrangère vers le staff : l'auteur est une référence opaque, nommée par
-- l'annuaire à la lecture.
--
-- ADDITIVE : deux tables neuves, rien n'est lu ni converti.
-- Retour arrière : `prisma/rollback/20261202090000_le_journal_des_telechargements_de_facture.sql`.

SET lock_timeout = '5s';

CREATE TABLE "public"."invoice_document_download" (
    "id"                       TEXT NOT NULL,
    "invoice_id"               TEXT NOT NULL,
    "downloaded_by_staff_id"   TEXT NOT NULL,
    "downloaded_at"            TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_document_download_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "invoice_document_download_invoice_id_fkey" FOREIGN KEY ("invoice_id")
        REFERENCES "public"."invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "invoice_document_download_invoice_id_downloaded_at_idx"
    ON "public"."invoice_document_download"("invoice_id", "downloaded_at");

CREATE FUNCTION "public"."invoice_document_download_append_only"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'invoice_document_download_append_only: un téléchargement ne se modifie ni ne s''efface (%)', OLD."id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_document_download_append_only"
    BEFORE UPDATE OR DELETE ON "public"."invoice_document_download"
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_document_download_append_only"();

-- LES DÉCLARATIONS DE RÈGLEMENT — le staff déclare une facture impayée, puis
-- de nouveau payée. Un REGISTRE D'AJOUTS : on n'écrit jamais l'état, on
-- inscrit le geste ; la dernière ligne d'une pièce fait foi. Le récap part
-- du principe qu'une pièce est réglée sauf signal contraire, et ce geste est
-- le signal (il prime sur un rejet bancaire).

CREATE TABLE "public"."invoice_payment_declaration" (
    "id"                    TEXT NOT NULL,
    "invoice_id"            TEXT NOT NULL,
    "state"                 TEXT NOT NULL,
    "declared_by_staff_id"  TEXT NOT NULL,
    "declared_at"           TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_payment_declaration_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "invoice_payment_declaration_state_known" CHECK ("state" IN ('unpaid', 'paid')),
    CONSTRAINT "invoice_payment_declaration_invoice_id_fkey" FOREIGN KEY ("invoice_id")
        REFERENCES "public"."invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "invoice_payment_declaration_invoice_id_declared_at_idx"
    ON "public"."invoice_payment_declaration"("invoice_id", "declared_at");

CREATE FUNCTION "public"."invoice_payment_declaration_append_only"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'invoice_payment_declaration_append_only: une déclaration ne se modifie ni ne s''efface (%), on en inscrit une autre', OLD."id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_payment_declaration_append_only"
    BEFORE UPDATE OR DELETE ON "public"."invoice_payment_declaration"
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_payment_declaration_append_only"();
