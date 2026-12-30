-- L'état d'encaissement d'une facture libre au prélèvement
-- (`plan-facture-libre-au-prelevement.md`, § 2.1). Additif : un type et une table
-- neufs, vides, que rien ne lit encore. La clé étrangère vers `manual_invoice`
-- refuse d'y suivre une facture de bons, qui garde ses états par commande
-- (`order_collection`).
--
-- Les deux clés étrangères verrouillent un instant `manual_invoice` et
-- `collection_batch_line` : plutôt échouer que de faire la queue derrière une
-- transaction longue.
SET lock_timeout = '5s';

CREATE TYPE "public"."InvoiceCollectionState" AS ENUM (
    'due', 'batched', 'excluded', 'collected', 'returned',
    'settled_otherwise', 'settled_by_transfer', 'written_off', 'nothing_due'
);

CREATE TABLE "public"."invoice_collection" (
    "invoice_id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "state" "public"."InvoiceCollectionState" NOT NULL,
    "batch_id" TEXT,
    "line_rank" INTEGER,
    "exclusion_reason" "public"."CollectionExclusionReason",
    "amount_cents" INTEGER NOT NULL,
    "settled_note" TEXT,
    "settled_by_staff_id" TEXT,
    "bank_transfer_id" TEXT,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_collection_pkey" PRIMARY KEY ("invoice_id"),
    CONSTRAINT "invoice_collection_manual_invoice_fkey"
        FOREIGN KEY ("invoice_id") REFERENCES "public"."manual_invoice"("invoice_id")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "invoice_collection_line_fkey"
        FOREIGN KEY ("batch_id", "line_rank")
        REFERENCES "public"."collection_batch_line"("batch_id", "rank")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    -- Une clé étrangère composée ignore une paire à moitié vide : les deux, ou aucune.
    CONSTRAINT "invoice_collection_line_whole"
        CHECK (num_nonnulls("batch_id", "line_rank") IN (0, 2)),
    CONSTRAINT "invoice_collection_in_a_line"
        CHECK (("state" IN ('batched', 'collected', 'returned')) = ("batch_id" IS NOT NULL)),
    CONSTRAINT "invoice_collection_excluded_has_reason"
        CHECK (("state" = 'excluded') = ("exclusion_reason" IS NOT NULL)),
    CONSTRAINT "invoice_collection_settled_has_note"
        CHECK (("state" = 'settled_otherwise') = ("settled_note" IS NOT NULL)),
    CONSTRAINT "invoice_collection_settled_is_signed"
        CHECK (("state" IN ('settled_otherwise', 'settled_by_transfer')) = ("settled_by_staff_id" IS NOT NULL)),
    CONSTRAINT "invoice_collection_transfer_cited"
        CHECK (("state" = 'settled_by_transfer') = ("bank_transfer_id" IS NOT NULL)),
    CONSTRAINT "invoice_collection_amount" CHECK (
        ("state" = 'nothing_due' AND "amount_cents" = 0)
        OR ("state" <> 'nothing_due' AND "amount_cents" > 0)
    )
);

CREATE INDEX "invoice_collection_state_idx" ON "public"."invoice_collection"("state");
CREATE INDEX "invoice_collection_batch_id_line_rank_idx"
    ON "public"."invoice_collection"("batch_id", "line_rank");
