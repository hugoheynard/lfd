-- Le brouillon de la commande d'un particulier (demandé par Hugo le
-- 2026-12-30) : une saisie interrompue, reprise depuis n'importe quel poste.
-- Celui des sociétés (`order_drafts`) est tenu par sa société, qu'un
-- particulier n'a pas. Un brouillon par personne, partagé par l'équipe.
--
-- Additive : une table neuve. Retour arrière : DROP TABLE.
CREATE TABLE "public"."particular_order_drafts" (
    "id" TEXT NOT NULL,
    "buyer_user_id" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "saved_by_staff_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "particular_order_drafts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "particular_order_drafts_buyer_user_id_key"
    ON "public"."particular_order_drafts"("buyer_user_id");

ALTER TABLE "public"."particular_order_drafts"
    ADD CONSTRAINT "particular_order_drafts_buyer_user_id_fkey"
    FOREIGN KEY ("buyer_user_id") REFERENCES "public"."users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
