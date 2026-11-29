-- L'ANNULATION CONSTATÉE — lot V1 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- §§ 29 et 30 (« V1 — l'annulation constatée, chez le commerce »).
--
-- Une commande qui ne partira jamais (non livrée par nous, client absent non
-- facturé, doublon) est ANNULÉE par l'équipe au-delà de « prête ». La cause
-- s'écrit avec l'annulation, dans la même écriture que le statut :
--
-- - `cancellation_observed_cause` : `not_delivered_by_us`, `customer_absent`
--   ou `duplicate`. Valeurs IRRÉVERSIBLES dès la première ligne (CLAUDE.md
--   § 8). NULL pour toute autre annulation, d'avant comme d'après.
-- - `cancellation_kept_order_id` : la commande GARDÉE d'un doublon, présente
--   si et seulement si la cause est `duplicate`. Clé étrangère vers la même
--   table, sans cascade : une commande ne se supprime pas.
--
-- Le CHECK de la paire suit le § 30 : `(cause = 'duplicate') IS NOT DISTINCT
-- FROM (kept IS NOT NULL)`, plus « cause NULL ⇒ kept NULL ». Écrit seul, le
-- premier terme vaudrait FALSE (et non NULL) sur chaque ligne sans cause —
-- `NULL IS NOT DISTINCT FROM false` est faux —, et refuserait toute la table.
--
-- Une cause n'existe que sur une commande annulée par l'équipe : c'est
-- l'équipe qui constate, jamais le client ni un balayage.
--
-- ADDITIVE : deux colonnes nullables, quatre contraintes, une clé étrangère.
-- Aucune ligne existante n'a de cause, toutes les satisfont. Aucun droit
-- accordé. Retour arrière : supprimer la clé étrangère et les contraintes,
-- puis les deux colonnes — seulement avant la première annulation constatée.

ALTER TABLE "public"."orders"
    ADD COLUMN "cancellation_observed_cause" TEXT,
    ADD COLUMN "cancellation_kept_order_id" TEXT;

ALTER TABLE "public"."orders"
    ADD CONSTRAINT "orders_cancellation_observed_cause_known"
        CHECK ("cancellation_observed_cause" IS NULL
            OR "cancellation_observed_cause" IN ('not_delivered_by_us', 'customer_absent', 'duplicate')),
    ADD CONSTRAINT "orders_cancellation_kept_order_iff_duplicate"
        CHECK (("cancellation_observed_cause" IS NULL AND "cancellation_kept_order_id" IS NULL)
            OR (("cancellation_observed_cause" = 'duplicate')
                IS NOT DISTINCT FROM ("cancellation_kept_order_id" IS NOT NULL))),
    ADD CONSTRAINT "orders_cancellation_kept_order_not_itself"
        CHECK ("cancellation_kept_order_id" IS DISTINCT FROM "id"),
    ADD CONSTRAINT "orders_cancellation_observed_by_staff"
        CHECK ("cancellation_observed_cause" IS NULL
            OR ("status" = 'cancelled' AND "cancelled_by_kind" = 'staff'));

ALTER TABLE "public"."orders"
    ADD CONSTRAINT "orders_cancellation_kept_order_id_fkey"
        FOREIGN KEY ("cancellation_kept_order_id") REFERENCES "public"."orders"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;
