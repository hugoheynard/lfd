-- LES CODES PROMO DE FOLIE EVENT — lot E4.5
-- documentation/folie-event/plan-e4.md, § 5.6, § 8 et § 3 bis (question 9).
--
-- `promo_code` : un code d'un événement, rangé en MAJUSCULES (la saisie est
-- insensible à la casse), unique par événement parmi les codes en service
-- (`promo_code_unique_per_event`, partielle sur `archived_at IS NULL`). Une
-- remise en centimes OU en pourcentage entier, jamais les deux ; les tarifs
-- visés, par leur identifiant (sans clé : un tarif retiré du programme ne
-- bloque pas son code) ; un nombre d'utilisations au plus, facultatif ; une
-- fenêtre de validité, facultative.
--
-- `used` compte les utilisations en cours ou converties : il monte par
-- `UPDATE … SET used = used + 1 WHERE max_uses IS NULL OR used < max_uses`,
-- comme une place, et redescend quand une utilisation passe `released`, une
-- seule fois. `used ≤ max_uses` en SQL. `overused` compte les utilisations
-- reprises AU-DELÀ du maximum par un paiement tardif (le client a payé ce
-- prix) : le dépassement est compté, visible, et ne fausse pas `used`.
--
-- `promo_use` : l'utilisation d'un code par une sélection, une par sélection
-- (`promo_use_one_per_selection`, qui tient aussi « une par code et par
-- sélection »). Elle recopie la remise et les tarifs visés au moment où le
-- code est posé : changer le code ensuite ne touche pas une sélection.
-- `held → paying → converted`, `held | paying → released`, `paying → held`,
-- `released → converted` (paiement tardif repris) ; `released_at` si et
-- seulement si rendue.
--
-- `seat_hold.floor_cents` : le plancher du tarif, figé avec le prix au moment
-- de garder. Une remise ne descend jamais sous lui (question 9).
--
-- Rien ne s'efface : un code s'archive, une utilisation se rend ; un
-- déclencheur refuse tout DELETE sur les deux tables.
--
-- ⚠️ Additive : deux tables neuves, une colonne nullable. Au retour arrière,
-- rien ne gêne une API qui ne les connaît pas.

CREATE TABLE "folie_event"."promo_code" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "percent_off" INTEGER,
    "amount_off_cents" INTEGER,
    "ticket_type_ids" TEXT[] NOT NULL,
    "max_uses" INTEGER,
    "used" INTEGER NOT NULL DEFAULT 0,
    "overused" INTEGER NOT NULL DEFAULT 0,
    "valid_from" TIMESTAMPTZ(3),
    "valid_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by" TEXT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "archived_by" TEXT,

    CONSTRAINT "promo_code_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_code_uppercase" CHECK ("code" = upper("code") AND length("code") BETWEEN 3 AND 32),
    CONSTRAINT "promo_code_one_discount" CHECK (("percent_off" IS NULL) <> ("amount_off_cents" IS NULL)),
    CONSTRAINT "promo_code_percent_within" CHECK ("percent_off" IS NULL OR ("percent_off" >= 1 AND "percent_off" <= 100)),
    CONSTRAINT "promo_code_amount_positive" CHECK ("amount_off_cents" IS NULL OR "amount_off_cents" > 0),
    CONSTRAINT "promo_code_targets" CHECK (cardinality("ticket_type_ids") >= 1),
    CONSTRAINT "promo_code_max_uses_positive" CHECK ("max_uses" IS NULL OR "max_uses" > 0),
    CONSTRAINT "promo_code_used_within" CHECK ("used" >= 0 AND ("max_uses" IS NULL OR "used" <= "max_uses")),
    CONSTRAINT "promo_code_overused_not_negative" CHECK ("overused" >= 0),
    CONSTRAINT "promo_code_window" CHECK ("valid_from" IS NULL OR "valid_until" IS NULL OR "valid_from" < "valid_until"),
    CONSTRAINT "promo_code_archived" CHECK (("archived_at" IS NULL) = ("archived_by" IS NULL))
);

CREATE TABLE "folie_event"."promo_use" (
    "id" TEXT NOT NULL,
    "selection_id" TEXT NOT NULL,
    "promo_code_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "percent_off" INTEGER,
    "amount_off_cents" INTEGER,
    "ticket_type_ids" TEXT[] NOT NULL,
    "state" TEXT NOT NULL,
    "taken_at" TIMESTAMPTZ(3) NOT NULL,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "promo_use_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_use_one_discount" CHECK (("percent_off" IS NULL) <> ("amount_off_cents" IS NULL)),
    CONSTRAINT "promo_use_state" CHECK ("state" IN ('held', 'paying', 'converted', 'released')),
    CONSTRAINT "promo_use_release" CHECK (("state" = 'released') = ("released_at" IS NOT NULL))
);

ALTER TABLE "folie_event"."seat_hold" ADD COLUMN "floor_cents" INTEGER;
ALTER TABLE "folie_event"."seat_hold" ADD CONSTRAINT "seat_hold_floor_within" CHECK ("floor_cents" IS NULL OR ("floor_cents" >= 0 AND "floor_cents" <= "unit_price_cents"));

CREATE UNIQUE INDEX "promo_code_unique_per_event" ON "folie_event"."promo_code"("event_id", "code") WHERE "archived_at" IS NULL;
CREATE INDEX "promo_code_legal_entity_id_event_id_idx" ON "folie_event"."promo_code"("legal_entity_id", "event_id");
CREATE UNIQUE INDEX "promo_use_one_per_selection" ON "folie_event"."promo_use"("selection_id");
CREATE INDEX "promo_use_promo_code_id_idx" ON "folie_event"."promo_use"("promo_code_id");

ALTER TABLE "folie_event"."promo_code" ADD CONSTRAINT "promo_code_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "folie_event"."event"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."promo_use" ADD CONSTRAINT "promo_use_selection_id_fkey" FOREIGN KEY ("selection_id") REFERENCES "folie_event"."selection"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."promo_use" ADD CONSTRAINT "promo_use_promo_code_id_fkey" FOREIGN KEY ("promo_code_id") REFERENCES "folie_event"."promo_code"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Un code s'archive, une utilisation se rend : ni l'un ni l'autre ne s'efface.
CREATE FUNCTION "folie_event"."promo_code_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.promo_code ne se supprime pas : archivez le code.';
END;
$$;

CREATE TRIGGER "promo_code_kept"
  BEFORE DELETE ON "folie_event"."promo_code"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."promo_code_kept"();

CREATE FUNCTION "folie_event"."promo_use_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.promo_use ne se supprime pas : rendez l''utilisation.';
END;
$$;

CREATE TRIGGER "promo_use_kept"
  BEFORE DELETE ON "folie_event"."promo_use"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."promo_use_kept"();
