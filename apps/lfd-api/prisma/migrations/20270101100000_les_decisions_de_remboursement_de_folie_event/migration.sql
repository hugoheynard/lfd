-- LES DÉCISIONS DE REMBOURSEMENT DE FOLIE EVENT — lot E5.1a
-- documentation/folie-event/plan-e5.md, § 6.1 et § 12.
--
-- `refund_decision` : ce que l'équipe a décidé de rendre sur une commande,
-- écrit avant tout appel à `payment`. Motif (`team_gesture`, `event_cancelled`,
-- `rescheduled_refund`, `paid_unfulfilled`), portée (`tickets` ou
-- `whole_purchase`), qui et quand, la décision d'annulation qui l'a produite
-- (unique avec la commande : une annulation ne rembourse une commande qu'une
-- fois), les demandes rendues par `payment`.
--
-- `refund_decision_line` : un billet par ligne, son montant et son taux,
-- recopiés du billet (le prix payé, remise comprise). Un billet n'est rendu
-- qu'une fois (`refund_decision_line_ticket_key`).
--
-- Décisions et lignes ne s'effacent ni ne changent (déclencheur) : ce sont
-- des pièces.
--
-- `order_refund` : la projection des issues de `payment` sur une commande,
-- tenue par `onRefundOutcome` — encaissé et remboursé, `refunded <= paid`.
--
-- Rien ne les écrit dans ce déploiement, sinon la projection : le geste de
-- rembourser vient au lot suivant (E5.1b).
--
-- ⚠️ Additive : trois tables neuves. Au retour arrière, une API qui ne les
-- connaît pas les ignore.

CREATE TABLE "folie_event"."refund_decision" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "decided_by" TEXT NOT NULL,
    "decided_at" TIMESTAMPTZ(3) NOT NULL,
    "event_cancellation_id" TEXT,
    "payment_request_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "refund_decision_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "refund_decision_reason" CHECK ("reason" IN ('team_gesture', 'event_cancelled', 'rescheduled_refund', 'paid_unfulfilled')),
    CONSTRAINT "refund_decision_scope" CHECK ("scope" IN ('tickets', 'whole_purchase')),
    CONSTRAINT "refund_decision_cancellation" CHECK (("reason" = 'event_cancelled') = ("event_cancellation_id" IS NOT NULL)),
    CONSTRAINT "refund_decision_unfulfilled_whole" CHECK ("reason" <> 'paid_unfulfilled' OR "scope" = 'whole_purchase')
);

CREATE UNIQUE INDEX "refund_decision_once_per_cancellation" ON "folie_event"."refund_decision"("event_cancellation_id", "purchase_id");
CREATE INDEX "refund_decision_purchase_id_idx" ON "folie_event"."refund_decision"("purchase_id");
CREATE INDEX "refund_decision_legal_entity_id_event_id_idx" ON "folie_event"."refund_decision"("legal_entity_id", "event_id");

ALTER TABLE "folie_event"."refund_decision" ADD CONSTRAINT "refund_decision_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "folie_event"."refund_decision_line" (
    "decision_id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "vat_rate_percent" DECIMAL(5,2),

    CONSTRAINT "refund_decision_line_pkey" PRIMARY KEY ("decision_id", "ticket_id"),
    CONSTRAINT "refund_decision_line_amount_not_negative" CHECK ("amount_cents" >= 0),
    CONSTRAINT "refund_decision_line_vat_rate_within" CHECK ("vat_rate_percent" IS NULL OR ("vat_rate_percent" >= 0 AND "vat_rate_percent" <= 100))
);

CREATE UNIQUE INDEX "refund_decision_line_ticket_key" ON "folie_event"."refund_decision_line"("ticket_id");

ALTER TABLE "folie_event"."refund_decision_line" ADD CONSTRAINT "refund_decision_line_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "folie_event"."refund_decision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."refund_decision_line" ADD CONSTRAINT "refund_decision_line_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "folie_event"."ticket"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une décision et ses lignes sont des pièces : ni effacées, ni réécrites.
CREATE FUNCTION "folie_event"."refund_decision_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.% ne se modifie ni ne se supprime : une décision de remboursement est une pièce.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "refund_decision_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."refund_decision"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."refund_decision_kept"();

CREATE TRIGGER "refund_decision_line_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."refund_decision_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."refund_decision_kept"();

CREATE TABLE "folie_event"."order_refund" (
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "paid_cents" INTEGER NOT NULL,
    "refunded_cents" INTEGER NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_refund_pkey" PRIMARY KEY ("purchase_id"),
    CONSTRAINT "order_refund_within_paid" CHECK ("refunded_cents" >= 0 AND "refunded_cents" <= "paid_cents")
);

ALTER TABLE "folie_event"."order_refund" ADD CONSTRAINT "order_refund_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- La projection se tient à jour ; elle ne s'efface pas.
CREATE FUNCTION "folie_event"."order_refund_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.order_refund ne se supprime pas : elle dit ce que la commande a reçu.';
END;
$$;

CREATE TRIGGER "order_refund_kept"
  BEFORE DELETE ON "folie_event"."order_refund"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."order_refund_kept"();
