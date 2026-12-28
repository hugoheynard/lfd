-- LA DEMANDE DE REMBOURSEMENT DE FOLIE EVENT — lot E5.1c
-- documentation/folie-event/plan-e5.md, § 12.2 (q3), § 12.5 et § 12.6.
--
-- `event.buyer_refund_hours_before` : jusqu'à combien d'heures avant le début
-- de sa séance l'acheteur peut demander le remboursement d'un billet payé ;
-- nul : il ne le peut pas. Jugé à la demande, de 0 à 720 heures.
--
-- `refund_wish` : la demande de l'acheteur, par le lien de ses billets. Elle ne
-- rend rien seule : une personne la valide en lot, et le remboursement passe
-- par une décision (`refund_decision`, motif `buyer_request`). Une demande en
-- attente par billet ; une demande tranchée ne change plus (déclencheur).
--
-- ⚠️ Additive : une colonne nullable, une table neuve, la liste des motifs de
-- décision ÉLARGIE. Au retour arrière, l'API d'E5.1b ignore la colonne et la
-- table, et ne relit pas le motif d'une décision.

ALTER TABLE "folie_event"."event" ADD COLUMN "buyer_refund_hours_before" INTEGER;
ALTER TABLE "folie_event"."event"
  ADD CONSTRAINT "event_buyer_refund_hours_within" CHECK ("buyer_refund_hours_before" IS NULL OR ("buyer_refund_hours_before" >= 0 AND "buyer_refund_hours_before" <= 720));

ALTER TABLE "folie_event"."refund_decision"
  DROP CONSTRAINT "refund_decision_reason",
  ADD CONSTRAINT "refund_decision_reason" CHECK ("reason" IN ('team_gesture', 'event_cancelled', 'rescheduled_refund', 'paid_unfulfilled', 'buyer_request'));

CREATE TABLE "folie_event"."refund_wish" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "settled_at" TIMESTAMPTZ(3),
    "settled_by" TEXT,
    "decision_id" TEXT,
    "lapse_reason" TEXT,

    CONSTRAINT "refund_wish_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "refund_wish_reason" CHECK ("reason" IN ('buyer_request')),
    CONSTRAINT "refund_wish_state" CHECK ("state" IN ('pending', 'granted', 'lapsed')),
    CONSTRAINT "refund_wish_settled" CHECK (("state" = 'pending') = ("settled_at" IS NULL) AND ("settled_by" IS NULL OR "settled_at" IS NOT NULL)),
    CONSTRAINT "refund_wish_granted" CHECK (("state" = 'granted') = ("decision_id" IS NOT NULL) AND ("state" <> 'granted' OR "settled_by" IS NOT NULL)),
    CONSTRAINT "refund_wish_lapsed" CHECK (("state" = 'lapsed') = ("lapse_reason" IS NOT NULL)),
    CONSTRAINT "refund_wish_lapse_reason" CHECK ("lapse_reason" IS NULL OR "lapse_reason" IN ('ticket_used', 'session_started', 'ticket_refunded'))
);

-- Une seule demande en attente par billet : redemander ne fait rien de plus.
CREATE UNIQUE INDEX "refund_wish_one_pending_per_ticket" ON "folie_event"."refund_wish"("ticket_id") WHERE "state" = 'pending';
CREATE INDEX "refund_wish_ticket_id_idx" ON "folie_event"."refund_wish"("ticket_id");
CREATE INDEX "refund_wish_purchase_id_idx" ON "folie_event"."refund_wish"("purchase_id");
CREATE INDEX "refund_wish_legal_entity_id_event_id_state_idx" ON "folie_event"."refund_wish"("legal_entity_id", "event_id", "state");

ALTER TABLE "folie_event"."refund_wish" ADD CONSTRAINT "refund_wish_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "folie_event"."ticket"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."refund_wish" ADD CONSTRAINT "refund_wish_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."refund_wish" ADD CONSTRAINT "refund_wish_decision_id_fkey" FOREIGN KEY ("decision_id") REFERENCES "folie_event"."refund_decision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une demande ne s'efface pas ; tranchée, elle ne change plus.
CREATE FUNCTION "folie_event"."refund_wish_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.refund_wish ne se supprime pas : une demande de remboursement reste.';
  END IF;
  IF OLD."state" <> 'pending' THEN
    RAISE EXCEPTION 'folie_event.refund_wish % est déjà tranchée : elle ne change plus.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "refund_wish_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."refund_wish"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."refund_wish_kept"();
