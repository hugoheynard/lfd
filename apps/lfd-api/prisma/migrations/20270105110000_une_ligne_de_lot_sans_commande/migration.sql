-- Une ligne de lot peut n'encaisser que des factures libres, sans commande
-- (`plan-facture-libre-au-prelevement.md`, § 2.3). La ligne garde leur nombre et
-- leur somme : l'écart « facturé moins bons » les retire, et la base refuse
-- toujours une ligne qui n'encaisse rien.
--
-- Additif et plus large : les lignes existantes ont au moins une commande et
-- prennent 0 et 0. Le code d'avant n'écrit que des lignes à commandes.
SET lock_timeout = '5s';

ALTER TABLE "public"."collection_batch_line"
    ADD COLUMN "manual_invoice_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "manual_invoices_cents" INTEGER NOT NULL DEFAULT 0;

-- La nouvelle contrainte se pose AVANT de retirer l'ancienne.
ALTER TABLE "public"."collection_batch_line"
    ADD CONSTRAINT "collection_batch_line_collects" CHECK (
        "order_count" >= 0
        AND "prior_order_count" >= 0 AND "prior_order_count" <= "order_count"
        AND "manual_invoice_count" >= 0 AND "manual_invoices_cents" >= 0
        AND ("manual_invoice_count" = 0) = ("manual_invoices_cents" = 0)
        AND "manual_invoices_cents" <= "amount_cents"
        AND "order_count" + "manual_invoice_count" >= 1
    );
ALTER TABLE "public"."collection_batch_line" DROP CONSTRAINT "collection_batch_line_orders";
