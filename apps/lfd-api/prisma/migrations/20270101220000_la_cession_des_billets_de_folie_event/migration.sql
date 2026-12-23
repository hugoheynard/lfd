-- Céder un billet de Folie Event : documentation/folie-event/plan-e6.md, § 5.
--
-- `event.transfer_allowed` : les billets payés et gratuits se cèdent ;
-- `event.transfer_invitations` : les invitations aussi, si l'équipe le permet.
--
-- `ticket_transfer` : l'offre faite à quelqu'un. Le billet reste au donneur
-- tant qu'elle n'est pas acceptée. Acceptée, l'ancien billet passe `cancelled`
-- (motif `transferred`) et un neuf naît, qui la désigne (`ticket.transfer_id`).
--
-- Un billet cédé garde l'origine de l'ancien (`ticket_reissue_keeps_origin`) :
-- l'argent reste à la commande. Le même déclencheur tient désormais son
-- détenteur : un report qui perdrait la cession rendrait le billet au donneur.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "transfer_allowed" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "transfer_invitations" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "event_transfer_invitations_need_transfers"
    CHECK ("transfer_allowed" OR NOT "transfer_invitations");

CREATE TABLE "folie_event"."ticket_transfer" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "recipient_name" TEXT,
    "recipient_email" TEXT,
    "language" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "offered_at" TIMESTAMPTZ(3) NOT NULL,
    "settled_at" TIMESTAMPTZ(3),

    CONSTRAINT "ticket_transfer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ticket_transfer_language" CHECK ("language" IN ('fr', 'en')),
    CONSTRAINT "ticket_transfer_state" CHECK ("state" IN ('offered', 'accepted', 'withdrawn', 'closed')),
    CONSTRAINT "ticket_transfer_settled" CHECK (("state" = 'offered') = ("settled_at" IS NULL)),
    -- Le destinataire d'une offre jamais acceptée s'efface après la séance ; les deux ensemble.
    CONSTRAINT "ticket_transfer_recipient" CHECK (
      ("recipient_name" IS NULL) = ("recipient_email" IS NULL)
      AND ("recipient_email" IS NOT NULL OR "state" IN ('withdrawn', 'closed'))
    )
);

-- Une seule offre vivante par billet.
CREATE UNIQUE INDEX "ticket_transfer_one_offered_per_ticket" ON "folie_event"."ticket_transfer"("ticket_id") WHERE "state" = 'offered';
CREATE INDEX "ticket_transfer_ticket_id_idx" ON "folie_event"."ticket_transfer"("ticket_id");
CREATE INDEX "ticket_transfer_legal_entity_id_event_id_idx" ON "folie_event"."ticket_transfer"("legal_entity_id", "event_id");
CREATE INDEX "ticket_transfer_session_id_state_idx" ON "folie_event"."ticket_transfer"("session_id", "state");

ALTER TABLE "folie_event"."ticket_transfer" ADD CONSTRAINT "ticket_transfer_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "folie_event"."ticket"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."ticket_transfer" ADD CONSTRAINT "ticket_transfer_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "folie_event"."ticket" ADD COLUMN "transfer_id" TEXT;
CREATE INDEX "ticket_transfer_id_idx" ON "folie_event"."ticket"("transfer_id");
ALTER TABLE "folie_event"."ticket" ADD CONSTRAINT "ticket_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "folie_event"."ticket_transfer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une offre ne s'efface pas ; tranchée, elle ne change plus, sauf pour oublier
-- le destinataire qui ne l'a pas acceptée.
CREATE FUNCTION "folie_event"."ticket_transfer_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.ticket_transfer ne se supprime pas : une cession reste.';
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."ticket_id" <> OLD."ticket_id" THEN
    RAISE EXCEPTION 'folie_event.ticket_transfer % : une cession ne change pas de billet.', OLD."id";
  END IF;
  IF OLD."state" <> 'offered'
     AND (NEW."state" <> OLD."state" OR NEW."settled_at" IS DISTINCT FROM OLD."settled_at"
          OR NEW."recipient_email" IS NOT NULL) THEN
    RAISE EXCEPTION 'folie_event.ticket_transfer % est déjà tranchée : elle ne change plus.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ticket_transfer_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."ticket_transfer"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_transfer_kept"();

CREATE OR REPLACE FUNCTION "folie_event"."ticket_reissue_keeps_origin"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  previous "folie_event"."ticket"%ROWTYPE;
BEGIN
  IF NEW."reissued_from" IS NULL THEN
    IF NEW."transfer_id" IS NOT NULL THEN
      RAISE EXCEPTION 'folie_event.ticket % : un billet cédé désigne celui qu''il remplace.', NEW."id";
    END IF;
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
  IF previous."cancellation_reason" = 'transferred' THEN
    IF NOT EXISTS (SELECT 1 FROM "folie_event"."ticket_transfer" t
                    WHERE t."id" = NEW."transfer_id" AND t."ticket_id" = previous."id"
                      AND t."state" = 'accepted') THEN
      RAISE EXCEPTION 'folie_event.ticket % : un billet cédé désigne la cession du billet %.', NEW."id", NEW."reissued_from";
    END IF;
  ELSIF NEW."transfer_id" IS DISTINCT FROM previous."transfer_id" THEN
    RAISE EXCEPTION 'folie_event.ticket % : un billet réémis garde le détenteur du billet %.', NEW."id", NEW."reissued_from";
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER "ticket_reissue_keeps_origin" ON "folie_event"."ticket";
CREATE TRIGGER "ticket_reissue_keeps_origin"
  BEFORE INSERT OR UPDATE OF "reissued_from", "registration_id", "offer_id", "purchase_id", "reissued_offer_id", "transfer_id" ON "folie_event"."ticket"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_reissue_keeps_origin"();
