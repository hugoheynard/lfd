-- LE DEVIS LIBRE (lot L9,
-- documentation/comptabilite/facturation/plan-facture-libre.md, § 2.6, § 2.12 decies).
--
-- ADDITIVE, deux tables neuves, rien de ce qui existe ne change :
--
-- 1. `manual_quote` : un devis libre, sa saisie (`entry`) et les MONTANTS
--    qu'il fige (`amounts`), que « Facturer ce devis » recopie sans
--    recalculer. États écrits `draft` → `sent` → `invoiced` | `declined` ;
--    « expiré » se juge à la lecture contre `valid_until`, jamais écrit.
--    `invoice_id` est OPAQUE (bloc `invoicing`) et UNIQUE : jamais deux
--    factures d'un même devis. Un devis ne se supprime pas
--    (`manual_quote_kept`).
-- 2. `manual_quote_counter` : le rang des devis d'une société par année, à
--    part de celui des factures ; avancé par `INSERT … ON CONFLICT DO UPDATE`,
--    qui verrouille la ligne jusqu'à la fin de la transaction.
--
-- Retour arrière : `prisma/rollback/20261213090000_le_devis_libre.sql`.

SET lock_timeout = '5s';

CREATE TABLE "public"."manual_quote" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "activity_id" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "buyer_kind" TEXT NOT NULL,
    "buyer_id" TEXT NOT NULL,
    "buyer_name" TEXT NOT NULL,
    "payment_choice" TEXT NOT NULL,
    "delivered_on" DATE NOT NULL,
    "delivered_until" DATE NOT NULL,
    "delivery_address_lines" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "valid_until" DATE NOT NULL,
    "entry" JSONB NOT NULL,
    "amounts" JSONB NOT NULL,
    "total_ht_cents" INTEGER NOT NULL,
    "total_ttc_cents" INTEGER NOT NULL,
    "invoice_id" TEXT,
    "decline_reason" TEXT,
    "duplicated_from_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by_staff_id" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "sent_at" TIMESTAMPTZ(3),
    "notice_requested_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "manual_quote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "manual_quote_activity_fkey" FOREIGN KEY ("activity_id")
        REFERENCES "public"."accounting_activity"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "manual_quote_number_shape" CHECK ("number" ~ '^DV-[A-Z]{2,6}-[0-9]{4}-[0-9]{6}$'),
    CONSTRAINT "manual_quote_state_known" CHECK ("state" IN ('draft', 'sent', 'invoiced', 'declined')),
    CONSTRAINT "manual_quote_revision_positive" CHECK ("revision" >= 1),
    CONSTRAINT "manual_quote_buyer_kind_known"
        CHECK ("buyer_kind" IN ('company', 'one_off_business', 'one_off_person')),
    CONSTRAINT "manual_quote_buyer_name_filled" CHECK (btrim("buyer_name") <> ''),
    CONSTRAINT "manual_quote_payment_choice_known"
        CHECK ("payment_choice" IN ('transfer', 'on_account', 'offered')),
    CONSTRAINT "manual_quote_delivery_order" CHECK ("delivered_until" >= "delivered_on"),
    CONSTRAINT "manual_quote_totals_positive" CHECK ("total_ht_cents" >= 0 AND "total_ttc_cents" >= 0),
    -- Une facture si et seulement si facturé ; un motif si et seulement si refusé.
    CONSTRAINT "manual_quote_invoiced_has_invoice"
        CHECK (("state" = 'invoiced') = ("invoice_id" IS NOT NULL)),
    CONSTRAINT "manual_quote_declined_has_reason"
        CHECK (("state" = 'declined') = ("decline_reason" IS NOT NULL)),
    -- Un brouillon n'est pas envoyé ; tout autre état l'a été.
    CONSTRAINT "manual_quote_sent_once" CHECK (("state" = 'draft') = ("sent_at" IS NULL))
);

CREATE UNIQUE INDEX "manual_quote_number_key" ON "public"."manual_quote"("number");
CREATE UNIQUE INDEX "manual_quote_invoice_id_key" ON "public"."manual_quote"("invoice_id");
CREATE INDEX "manual_quote_legal_entity_id_idx" ON "public"."manual_quote"("legal_entity_id");
CREATE INDEX "manual_quote_created_at_idx" ON "public"."manual_quote"("created_at");

CREATE FUNCTION "public"."manual_quote_kept"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'manual_quote_kept: le devis % ne se supprime pas : il a pu partir chez le client', OLD."number";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "manual_quote_kept"
    BEFORE DELETE ON "public"."manual_quote"
    FOR EACH ROW EXECUTE FUNCTION "public"."manual_quote_kept"();

CREATE TABLE "public"."manual_quote_counter" (
    "legal_entity_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "last_rank" INTEGER NOT NULL,

    CONSTRAINT "manual_quote_counter_pkey" PRIMARY KEY ("legal_entity_id", "year"),
    CONSTRAINT "manual_quote_counter_rank_positive" CHECK ("last_rank" >= 1)
);
