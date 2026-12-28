-- Inviter par un lien à usage limité, et limiter les invitations de chaque
-- personne de l'équipe : documentation/folie-event/plan-outils-equipe.md, § 8.
--
-- `event.offer_quota_per_staff` : NULL partout, aucun événement existant ne change.
--
-- `offer_link` : ce que le lien donne. Il se ferme, il ne se réécrit ni ne
-- s'efface (déclencheur) ; seule la séance suit un report. Aucun secret ici : le
-- jeton du lien est signé.
--
-- `offer_link_claim` : une adresse, une place. L'unicité est ici et pas sur
-- l'offre, qui ne porte pas d'adresse ; l'adresse y est une empreinte SHA-256.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "offer_quota_per_staff" INTEGER,
  ADD CONSTRAINT "event_offer_quota_per_staff_positive" CHECK ("offer_quota_per_staff" > 0);

CREATE TABLE "folie_event"."offer_link" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "ticket_type_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "max_claims" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "offer_link_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "offer_link_max_claims" CHECK ("max_claims" BETWEEN 1 AND 500),
    CONSTRAINT "offer_link_reason" CHECK ("reason" IN ('artist', 'press', 'partner', 'commercial', 'other'))
);

CREATE INDEX "offer_link_legal_entity_id_event_id_idx"
  ON "folie_event"."offer_link"("legal_entity_id", "event_id");
CREATE INDEX "offer_link_session_id_idx" ON "folie_event"."offer_link"("session_id");
CREATE INDEX "offer_link_ticket_type_id_idx" ON "folie_event"."offer_link"("ticket_type_id");

ALTER TABLE "folie_event"."offer_link"
  ADD CONSTRAINT "offer_link_session_id_fkey" FOREIGN KEY ("session_id")
  REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "offer_link_ticket_type_id_fkey" FOREIGN KEY ("ticket_type_id")
  REFERENCES "folie_event"."ticket_type"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "folie_event"."offer_link_claim" (
    "link_id" TEXT NOT NULL,
    "address_print" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "claimed_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "offer_link_claim_pkey" PRIMARY KEY ("link_id", "address_print")
);

CREATE UNIQUE INDEX "offer_link_claim_offer_id_key" ON "folie_event"."offer_link_claim"("offer_id");

ALTER TABLE "folie_event"."offer_link_claim"
  ADD CONSTRAINT "offer_link_claim_link_id_fkey" FOREIGN KEY ("link_id")
  REFERENCES "folie_event"."offer_link"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT "offer_link_claim_offer_id_fkey" FOREIGN KEY ("offer_id")
  REFERENCES "folie_event"."ticket_offer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "folie_event"."offer_link_is_kept"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'un lien d''invitation se ferme, il ne s''efface pas (%)', OLD."id";
  END IF;
  IF (NEW."id", NEW."legal_entity_id", NEW."event_id", NEW."ticket_type_id", NEW."reason",
      NEW."note", NEW."max_claims", NEW."expires_at", NEW."created_by", NEW."created_at")
     IS DISTINCT FROM
     (OLD."id", OLD."legal_entity_id", OLD."event_id", OLD."ticket_type_id", OLD."reason",
      OLD."note", OLD."max_claims", OLD."expires_at", OLD."created_by", OLD."created_at")
     OR (OLD."closed_at" IS NOT NULL AND NEW."closed_at" IS DISTINCT FROM OLD."closed_at") THEN
    RAISE EXCEPTION 'un lien d''invitation se ferme, il ne se réécrit pas (%)', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "offer_link_is_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."offer_link"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."offer_link_is_kept"();
