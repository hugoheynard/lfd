-- Mettre en vente un billet de Folie Event : documentation/folie-event/plan-e6.md, § 6.1 et § 6.2.
--
-- `event.resale_*` : comment les billets payés se revendent. Fermée par défaut
-- (`resale_price` NULL) : aucun événement existant ne change.
--
-- `resale_listing` : l'annonce. Le billet reste au vendeur ; elle fige ce qu'on
-- lui a promis (le mode de prix, les frais, ce que sa carte a payé).

ALTER TABLE "folie_event"."event"
  ADD COLUMN "resale_price" TEXT,
  ADD COLUMN "resale_opens" TEXT NOT NULL DEFAULT 'sold_out',
  ADD COLUMN "resale_closes_minutes" INTEGER NOT NULL DEFAULT 120,
  ADD COLUMN "resale_fee_cents" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "event_resale_price" CHECK ("resale_price" IN ('current', 'paid', 'seller')),
  ADD CONSTRAINT "event_resale_opens" CHECK ("resale_opens" IN ('sold_out', 'always')),
  -- Un paiement commencé dure 45 minutes au plus : il finit avant les portes.
  ADD CONSTRAINT "event_resale_closes_minutes" CHECK ("resale_closes_minutes" BETWEEN 60 AND 43200),
  ADD CONSTRAINT "event_resale_fee_cents" CHECK ("resale_fee_cents" BETWEEN 0 AND 10000000);

CREATE TABLE "folie_event"."resale_listing" (
    "id" TEXT NOT NULL,
    "ticket_id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "ticket_type_id" TEXT NOT NULL,
    "price" TEXT NOT NULL,
    "asked_cents" INTEGER,
    "paid_cents" INTEGER NOT NULL,
    "fee_cents" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "listed_at" TIMESTAMPTZ(3) NOT NULL,
    "settled_at" TIMESTAMPTZ(3),

    CONSTRAINT "resale_listing_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "resale_listing_price" CHECK ("price" IN ('current', 'paid', 'seller')),
    CONSTRAINT "resale_listing_state" CHECK ("state" IN ('listed', 'withdrawn', 'closed')),
    CONSTRAINT "resale_listing_settled" CHECK (("state" = 'listed') = ("settled_at" IS NULL)),
    -- Le vendeur reçoit toujours quelque chose, et jamais plus que ce que sa carte a payé.
    CONSTRAINT "resale_listing_fee" CHECK ("fee_cents" >= 0 AND "paid_cents" > "fee_cents"),
    CONSTRAINT "resale_listing_asked" CHECK (
      ("price" = 'seller') = ("asked_cents" IS NOT NULL)
      AND ("asked_cents" IS NULL OR ("asked_cents" > "fee_cents" AND "asked_cents" <= "paid_cents"))
    )
);

-- Une seule annonce vivante par billet.
CREATE UNIQUE INDEX "resale_listing_one_listed_per_ticket" ON "folie_event"."resale_listing"("ticket_id") WHERE "state" = 'listed';
CREATE INDEX "resale_listing_ticket_id_idx" ON "folie_event"."resale_listing"("ticket_id");
CREATE INDEX "resale_listing_legal_entity_id_event_id_idx" ON "folie_event"."resale_listing"("legal_entity_id", "event_id");
CREATE INDEX "resale_listing_session_id_state_ticket_type_id_listed_at_idx" ON "folie_event"."resale_listing"("session_id", "state", "ticket_type_id", "listed_at");

ALTER TABLE "folie_event"."resale_listing" ADD CONSTRAINT "resale_listing_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "folie_event"."ticket"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."resale_listing" ADD CONSTRAINT "resale_listing_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- L'argent d'une revente retourne à la carte qui a payé : l'annonce est celle
-- d'un billet valide, payé, que son acheteur tient encore.
CREATE FUNCTION "folie_event"."resale_listing_of_paid_ticket"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "folie_event"."ticket" t
     WHERE t."id" = NEW."ticket_id" AND t."state" = 'valid' AND t."transfer_id" IS NULL
       AND t."purchase_id" = NEW."purchase_id" AND t."legal_entity_id" = NEW."legal_entity_id"
       AND t."event_id" = NEW."event_id" AND t."session_id" = NEW."session_id"
       AND t."ticket_type_id" = NEW."ticket_type_id" AND t."print_price_cents" = NEW."paid_cents"
  ) THEN
    RAISE EXCEPTION 'folie_event.resale_listing % : seul un billet valide, payé et tenu par son acheteur se met en vente.', NEW."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "resale_listing_of_paid_ticket"
  BEFORE INSERT ON "folie_event"."resale_listing"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."resale_listing_of_paid_ticket"();

-- Une annonce ne s'efface pas ; ce qu'elle a promis ne change pas, et tranchée elle ne revit pas.
CREATE FUNCTION "folie_event"."resale_listing_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.resale_listing ne se supprime pas : une annonce reste.';
  END IF;
  IF OLD."state" <> 'listed' THEN
    RAISE EXCEPTION 'folie_event.resale_listing % est déjà tranchée : elle ne change plus.', OLD."id";
  END IF;
  IF (NEW."id", NEW."ticket_id", NEW."purchase_id", NEW."legal_entity_id", NEW."event_id",
      NEW."session_id", NEW."ticket_type_id", NEW."price", NEW."paid_cents", NEW."fee_cents", NEW."listed_at")
     IS DISTINCT FROM
     (OLD."id", OLD."ticket_id", OLD."purchase_id", OLD."legal_entity_id", OLD."event_id",
      OLD."session_id", OLD."ticket_type_id", OLD."price", OLD."paid_cents", OLD."fee_cents", OLD."listed_at")
     OR NEW."asked_cents" IS DISTINCT FROM OLD."asked_cents" THEN
    RAISE EXCEPTION 'folie_event.resale_listing % : ce qui a été promis au vendeur ne change pas.', OLD."id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "resale_listing_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."resale_listing"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."resale_listing_kept"();
