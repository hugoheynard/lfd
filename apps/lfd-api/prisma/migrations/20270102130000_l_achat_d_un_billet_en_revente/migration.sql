-- Acheter un billet remis en vente : documentation/folie-event/plan-e6.md, § 6.3 à § 6.5.
--
-- `seat_hold.resale_listing_id` : la garde qui tient une annonce, le temps du
-- paiement. Une place par garde, et une seule garde vivante ou convertie par
-- annonce : c'est l'arbitre entre deux acheteurs.
--
-- `resale_listing` apprend `sold` : le prix payé, ce qui est dû au vendeur et la
-- commande qui l'a acheté, figés ensemble.
--
-- `refund_decision` apprend `resold` : la vente décide seule, `decided_by` est
-- donc nul pour ce motif et lui seul ; une décision par annonce.
--
-- Additive : des colonnes nullables, des listes élargies, un NOT NULL levé. Au
-- retour arrière, ne pas remettre ce NOT NULL : des décisions sans auteur existent.

ALTER TABLE "folie_event"."seat_hold"
  ADD COLUMN "resale_listing_id" TEXT,
  ADD CONSTRAINT "seat_hold_resale_one_seat" CHECK ("resale_listing_id" IS NULL OR "count" = 1);
CREATE UNIQUE INDEX "seat_hold_one_per_listing" ON "folie_event"."seat_hold"("resale_listing_id") WHERE "state" <> 'released';
CREATE INDEX "seat_hold_resale_listing_id_idx" ON "folie_event"."seat_hold"("resale_listing_id");
ALTER TABLE "folie_event"."seat_hold" ADD CONSTRAINT "seat_hold_resale_listing_id_fkey" FOREIGN KEY ("resale_listing_id") REFERENCES "folie_event"."resale_listing"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "folie_event"."resale_listing"
  ADD COLUMN "sold_cents" INTEGER,
  ADD COLUMN "due_cents" INTEGER,
  ADD COLUMN "sold_purchase_id" TEXT,
  DROP CONSTRAINT "resale_listing_state",
  ADD CONSTRAINT "resale_listing_state" CHECK ("state" IN ('listed', 'withdrawn', 'closed', 'sold')),
  ADD CONSTRAINT "resale_listing_sold" CHECK (
    ("state" = 'sold') = ("sold_cents" IS NOT NULL)
    AND ("state" = 'sold') = ("due_cents" IS NOT NULL)
    AND ("state" = 'sold') = ("sold_purchase_id" IS NOT NULL)
  ),
  -- Ce que l'acheteur paie, jamais plus que ce que la carte du vendeur a payé, moins les frais.
  ADD CONSTRAINT "resale_listing_due" CHECK (
    "due_cents" IS NULL OR ("due_cents" > 0 AND "due_cents" = LEAST("paid_cents", "sold_cents") - "fee_cents")
  );
CREATE INDEX "resale_listing_sold_purchase_id_idx" ON "folie_event"."resale_listing"("sold_purchase_id");
ALTER TABLE "folie_event"."resale_listing" ADD CONSTRAINT "resale_listing_sold_purchase_id_fkey" FOREIGN KEY ("sold_purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "folie_event"."refund_decision"
  ADD COLUMN "resale_listing_id" TEXT,
  ALTER COLUMN "decided_by" DROP NOT NULL,
  DROP CONSTRAINT "refund_decision_reason",
  ADD CONSTRAINT "refund_decision_reason" CHECK ("reason" IN ('team_gesture', 'event_cancelled', 'rescheduled_refund', 'paid_unfulfilled', 'buyer_request', 'resold')),
  ADD CONSTRAINT "refund_decision_resold" CHECK (
    ("reason" = 'resold') = ("resale_listing_id" IS NOT NULL)
    AND ("reason" = 'resold') = ("decided_by" IS NULL)
    AND ("reason" <> 'resold' OR "scope" = 'tickets')
  );
CREATE UNIQUE INDEX "refund_decision_resale_listing_id_key" ON "folie_event"."refund_decision"("resale_listing_id");
ALTER TABLE "folie_event"."refund_decision" ADD CONSTRAINT "refund_decision_resale_listing_id_fkey" FOREIGN KEY ("resale_listing_id") REFERENCES "folie_event"."resale_listing"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une revente rembourse le vendeur de SA vente, du montant qu'elle a figé : ni
-- une autre commande, ni un autre billet, ni un autre montant.
CREATE FUNCTION "folie_event"."refund_line_of_resale"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  listing_id TEXT;
  seller_purchase TEXT;
BEGIN
  SELECT d."resale_listing_id", d."purchase_id" INTO listing_id, seller_purchase
    FROM "folie_event"."refund_decision" d WHERE d."id" = NEW."decision_id";
  IF listing_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "folie_event"."resale_listing" l
     WHERE l."id" = listing_id AND l."state" = 'sold' AND l."purchase_id" = seller_purchase
       AND l."ticket_id" = NEW."ticket_id" AND l."due_cents" = NEW."amount_cents"
  ) THEN
    RAISE EXCEPTION 'folie_event.refund_decision_line % : une revente rend au vendeur le montant figé à la vente de ce billet.', NEW."decision_id";
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "refund_line_of_resale"
  BEFORE INSERT ON "folie_event"."refund_decision_line"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."refund_line_of_resale"();
