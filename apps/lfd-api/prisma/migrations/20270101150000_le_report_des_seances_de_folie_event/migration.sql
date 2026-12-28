-- LE REPORT DES SÉANCES DE FOLIE EVENT — lot E5.3b
-- documentation/folie-event/plan-e5.md, § 6.3, § 12.2 (q5, q7), § 12.5 et § 12.6.
--
-- Une séance reportée est archivée ; la nouvelle la désigne
-- (`session.rescheduled_from`, unique : une séance est reportée une fois au
-- plus). Chaque billet valide de l'ancienne passe annulé (motif `rescheduled`)
-- et un billet neuf naît sur la nouvelle, qui désigne l'ancien
-- (`ticket.reissued_from`, colonne d'E5.3a).
--
-- Le réémis d'une offre ne porte pas `offer_id` (unique : une offre, un
-- billet) ; il porte `reissued_offer_id`, l'offre racine, recopiée de billet
-- en billet. `ticket_issued_by` devient : une origine et une seule parmi
-- l'inscription, l'offre, la commande et l'offre racine d'un réémis. Un
-- déclencheur tient qu'un réémis garde l'origine du billet qu'il remplace.
--
-- La demande de remboursement admet le motif `rescheduled_refund` (après un
-- report, jusqu'à la veille), et sa chute la raison `session_rescheduled` (le
-- billet demandé a été reporté avant la validation).
--
-- `cancellation_refund_failure` : les échecs de l'exécuteur d'une annulation
-- payante, par commande. Après cinq échecs, la commande sort du balayage
-- (`set_aside_at`) jusqu'à ce qu'une personne la relance.
--
-- ⚠️ Retour arrière : l'API d'E5.3a lit déjà `rescheduled` et `reissued_from`.
-- Revenir avant E5.3a relirait les billets reportés en 500 (motif inconnu) ;
-- revenir à E5.3a relirait un réémis d'offre comme « sans origine » (il ne
-- connaît pas `reissued_offer_id`) : ne pas revenir en arrière une fois un
-- report écrit. Additive : colonnes nullables, une table neuve, des
-- contraintes ÉLARGIES (posées `NOT VALID` puis validées).

-- La séance reportée.
ALTER TABLE "folie_event"."session" ADD COLUMN "rescheduled_from" TEXT;
CREATE UNIQUE INDEX "session_rescheduled_from_key" ON "folie_event"."session"("rescheduled_from");
ALTER TABLE "folie_event"."session"
  ADD CONSTRAINT "session_rescheduled_from_fkey" FOREIGN KEY ("rescheduled_from") REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."session"
  ADD CONSTRAINT "session_not_rescheduled_from_itself" CHECK ("rescheduled_from" IS NULL OR "rescheduled_from" <> "id");

-- L'offre racine d'un billet réémis.
ALTER TABLE "folie_event"."ticket" ADD COLUMN "reissued_offer_id" TEXT;
CREATE INDEX "ticket_reissued_offer_id_idx" ON "folie_event"."ticket"("reissued_offer_id");
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_reissued_offer_id_fkey" FOREIGN KEY ("reissued_offer_id") REFERENCES "folie_event"."ticket_offer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_reissued_offer_is_reissued" CHECK ("reissued_offer_id" IS NULL OR "reissued_from" IS NOT NULL);

ALTER TABLE "folie_event"."ticket" DROP CONSTRAINT "ticket_issued_by";
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_issued_by" CHECK (num_nonnulls("registration_id", "offer_id", "purchase_id", "reissued_offer_id") = 1) NOT VALID;
ALTER TABLE "folie_event"."ticket" VALIDATE CONSTRAINT "ticket_issued_by";

-- Un réémis garde l'origine de celui qu'il remplace : la même inscription, la
-- même commande, ou l'offre racine (le billet offert, ou son offre racine).
CREATE FUNCTION "folie_event"."ticket_reissue_keeps_origin"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  previous "folie_event"."ticket"%ROWTYPE;
BEGIN
  IF NEW."reissued_from" IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO previous FROM "folie_event"."ticket" WHERE "id" = NEW."reissued_from";
  IF NEW."offer_id" IS NOT NULL
     OR NEW."registration_id" IS DISTINCT FROM previous."registration_id"
     OR NEW."purchase_id" IS DISTINCT FROM previous."purchase_id"
     OR NEW."reissued_offer_id" IS DISTINCT FROM coalesce(previous."offer_id", previous."reissued_offer_id")
     OR NEW."legal_entity_id" <> previous."legal_entity_id"
     OR NEW."event_id" <> previous."event_id" THEN
    RAISE EXCEPTION 'folie_event.ticket % : un billet réémis garde l''origine du billet %.', NEW."id", NEW."reissued_from";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ticket_reissue_keeps_origin"
  BEFORE INSERT OR UPDATE OF "reissued_from", "registration_id", "offer_id", "purchase_id", "reissued_offer_id" ON "folie_event"."ticket"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_reissue_keeps_origin"();

-- La demande de remboursement après un report.
ALTER TABLE "folie_event"."refund_wish" DROP CONSTRAINT "refund_wish_reason";
ALTER TABLE "folie_event"."refund_wish"
  ADD CONSTRAINT "refund_wish_reason" CHECK ("reason" IN ('buyer_request', 'rescheduled_refund')) NOT VALID;
ALTER TABLE "folie_event"."refund_wish" VALIDATE CONSTRAINT "refund_wish_reason";

ALTER TABLE "folie_event"."refund_wish" DROP CONSTRAINT "refund_wish_lapse_reason";
ALTER TABLE "folie_event"."refund_wish"
  ADD CONSTRAINT "refund_wish_lapse_reason" CHECK ("lapse_reason" IS NULL OR "lapse_reason" IN ('ticket_used', 'session_started', 'ticket_refunded', 'session_rescheduled')) NOT VALID;
ALTER TABLE "folie_event"."refund_wish" VALIDATE CONSTRAINT "refund_wish_lapse_reason";

-- Les échecs de l'exécuteur d'une annulation payante, par commande.
CREATE TABLE "folie_event"."cancellation_refund_failure" (
    "event_cancellation_id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "failures" INTEGER NOT NULL,
    "last_failed_at" TIMESTAMPTZ(3) NOT NULL,
    "last_error" TEXT NOT NULL,
    "set_aside_at" TIMESTAMPTZ(3),
    "retried_at" TIMESTAMPTZ(3),
    "retried_by" TEXT,

    CONSTRAINT "cancellation_refund_failure_pkey" PRIMARY KEY ("event_cancellation_id", "purchase_id"),
    CONSTRAINT "cancellation_refund_failure_count" CHECK ("failures" >= 0),
    CONSTRAINT "cancellation_refund_failure_retry" CHECK (("retried_at" IS NULL) = ("retried_by" IS NULL))
);

CREATE INDEX "cancellation_refund_failure_legal_entity_id_event_id_idx" ON "folie_event"."cancellation_refund_failure"("legal_entity_id", "event_id");
ALTER TABLE "folie_event"."cancellation_refund_failure" ADD CONSTRAINT "cancellation_refund_failure_event_cancellation_id_fkey" FOREIGN KEY ("event_cancellation_id") REFERENCES "folie_event"."event_cancellation"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."cancellation_refund_failure" ADD CONSTRAINT "cancellation_refund_failure_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "folie_event"."cancellation_refund_failure_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.cancellation_refund_failure ne se supprime pas : l''échec d''une commande reste.';
END;
$$;

CREATE TRIGGER "cancellation_refund_failure_kept"
  BEFORE DELETE ON "folie_event"."cancellation_refund_failure"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."cancellation_refund_failure_kept"();
