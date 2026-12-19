-- LES COMMANDES DE FOLIE EVENT ET LE BILLET PAYÉ — lot E4.4
-- documentation/folie-event/plan-e4.md, § 5.3, § 5.4, § 8 et § 13 (points 1, 3 et 5).
--
-- `purchase` : la commande qui naît d'une sélection au moment de payer, le
-- sujet `folie_event_order` que le bloc `payment` encaisse (le mot `order`
-- est réservé en SQL). Une commande par sélection (`purchase_one_per_selection`).
-- Son total est en centimes, figé à sa naissance sur les prix des gardes ; le
-- compte qui encaisse est recopié de l'événement à cet instant.
--
-- `open → paid`, `open → paid_unfulfilled` (payée sans place à donner),
-- `paid | paid_unfulfilled → refunded_by_hand` (l'équipe a remboursé dans le
-- tableau de bord du prestataire, qui et quand). `paid_at` est posé une fois et
-- ne change plus (déclencheur). `overbooked` : des places reprises au-delà de
-- la jauge, sur la politique « dépasser la jauge » de l'événement.
--
-- `selection.paying_until` : l'échéance du paiement, posée par « payer », au
-- plus quinze minutes après celle de la sélection (§ 13, point 1). Passé ce
-- temps, le balayage annule l'intention, et ne rend les places qu'une fois
-- l'annulation confirmée.
--
-- `ticket` : une troisième origine, la commande (`purchase_id`) ; la mention
-- `paid`, portée par un billet de commande et lui seul ; le taux de TVA
-- imprimé, absent des billets déjà émis. `ticket_issued_by` et
-- `ticket_print_mention` se remplacent par des contraintes plus larges, qui
-- admettent toutes les lignes existantes.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE sur `purchase`.
--
-- ⚠️ Additive : une table neuve, des colonnes nullables, deux contraintes
-- élargies. Au retour arrière, rien ne gêne une API qui ne les connaît pas —
-- elle n'écrit ni commande, ni billet payé.

CREATE TABLE "folie_event"."purchase" (
    "id" TEXT NOT NULL,
    "selection_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "card_account" TEXT NOT NULL,
    "card_payment_id" TEXT,
    "state" TEXT NOT NULL,
    "overbooked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "paid_at" TIMESTAMPTZ(3),
    "refunded_by_hand_by" TEXT,
    "refunded_by_hand_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "purchase_total_not_negative" CHECK ("total_cents" >= 0),
    CONSTRAINT "purchase_state" CHECK ("state" IN ('open', 'paid', 'paid_unfulfilled', 'refunded_by_hand')),
    CONSTRAINT "purchase_paid" CHECK (("state" = 'open') = ("paid_at" IS NULL)),
    CONSTRAINT "purchase_refunded_by_hand" CHECK (
      ("refunded_by_hand_by" IS NULL) = ("refunded_by_hand_at" IS NULL)
      AND ("state" = 'refunded_by_hand') = ("refunded_by_hand_at" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "purchase_one_per_selection" ON "folie_event"."purchase"("selection_id");
CREATE INDEX "purchase_legal_entity_id_event_id_idx" ON "folie_event"."purchase"("legal_entity_id", "event_id");
CREATE INDEX "purchase_state_idx" ON "folie_event"."purchase"("state");

ALTER TABLE "folie_event"."purchase" ADD CONSTRAINT "purchase_selection_id_fkey" FOREIGN KEY ("selection_id") REFERENCES "folie_event"."selection"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une commande ne s'efface pas ; payée, elle le reste à la même heure.
CREATE FUNCTION "folie_event"."purchase_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'folie_event.purchase ne se supprime pas : elle garde son paiement.';
  END IF;
  IF OLD."paid_at" IS NOT NULL AND NEW."paid_at" IS DISTINCT FROM OLD."paid_at" THEN
    RAISE EXCEPTION 'folie_event.purchase.paid_at est posé une fois et ne change plus.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "purchase_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."purchase"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."purchase_kept"();

ALTER TABLE "folie_event"."selection" ADD COLUMN "paying_until" TIMESTAMPTZ(3);
ALTER TABLE "folie_event"."selection"
  ADD CONSTRAINT "selection_paying_until_within" CHECK ("paying_until" IS NULL OR "paying_until" <= "expires_at" + INTERVAL '15 minutes'),
  ADD CONSTRAINT "selection_paying_has_until" CHECK ("state" NOT IN ('paying', 'paid') OR "paying_until" IS NOT NULL);
CREATE INDEX "selection_state_paying_until_idx" ON "folie_event"."selection"("state", "paying_until");

ALTER TABLE "folie_event"."ticket" ADD COLUMN "purchase_id" TEXT;
ALTER TABLE "folie_event"."ticket" ADD COLUMN "print_vat_rate_percent" DECIMAL(5,2);
ALTER TABLE "folie_event"."ticket" DROP CONSTRAINT "ticket_issued_by";
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_issued_by" CHECK (num_nonnulls("registration_id", "offer_id", "purchase_id") = 1);
ALTER TABLE "folie_event"."ticket" DROP CONSTRAINT "ticket_print_mention";
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_print_mention" CHECK ("print_mention" IN ('free', 'invitation', 'paid')),
  ADD CONSTRAINT "ticket_paid_mention" CHECK (("print_mention" = 'paid') = ("purchase_id" IS NOT NULL)),
  ADD CONSTRAINT "ticket_print_vat_rate_within" CHECK ("print_vat_rate_percent" IS NULL OR ("print_vat_rate_percent" >= 0 AND "print_vat_rate_percent" <= 100));
CREATE INDEX "ticket_purchase_id_idx" ON "folie_event"."ticket"("purchase_id");
ALTER TABLE "folie_event"."ticket" ADD CONSTRAINT "ticket_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
