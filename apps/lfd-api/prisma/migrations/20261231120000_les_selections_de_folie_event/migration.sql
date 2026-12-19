-- LES SÉLECTIONS ET LES PLACES GARDÉES DE FOLIE EVENT — lot E4.3
-- documentation/folie-event/plan-e4.md, § 5.2, § 5.8, § 8 et § 13 (points 1 et 2).
--
-- `selection` : un acheteur (e-mail, nom, langue), une société, un événement,
-- une ÉCHÉANCE posée à la création et jamais repoussée, et la politique du
-- paiement tardif recopiée de l'événement. `open → paying → paid`,
-- `open → expired`, `paying → expired`. Le secret qui l'ouvre n'est gardé que
-- par son empreinte SHA-256 ; l'adresse IP cliente aussi, pour compter les
-- sélections d'une même connexion sans la garder en clair.
--
-- Une seule sélection non close (`open` ou `paying`) par e-mail et par
-- événement : unicité PARTIELLE, que Prisma ne sait pas décrire.
--
-- `seat_hold` : des places gardées, à un prix unitaire figé, avec le taux
-- résolu et la règle qui a donné le prix. Une garde EST dans la jauge
-- (`seat_stock.taken`, `ticket_type_stock.taken`) : rien d'autre ne compte les
-- places. `held → paying → converted`, `held → released`, `paying → released` ;
-- `released_at` si et seulement si rendue. L'e-mail n'y est gardé que par son
-- empreinte, pour le plafond par adresse.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE sur les deux tables.
--
-- ⚠️ Additive : deux tables neuves, deux fonctions, deux déclencheurs. Au
-- retour arrière, elles restent, sans gêner une API qui ne les connaît pas.

CREATE TABLE "folie_event"."selection" (
    "id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "client_ip_hash" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "late_payment_policy" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "expired_at" TIMESTAMPTZ(3),

    CONSTRAINT "selection_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "selection_email_lowercase" CHECK ("email" = lower("email")),
    CONSTRAINT "selection_language" CHECK ("language" IN ('fr', 'en')),
    CONSTRAINT "selection_state" CHECK ("state" IN ('open', 'paying', 'paid', 'expired')),
    CONSTRAINT "selection_late_payment_policy" CHECK ("late_payment_policy" IN ('refund', 'overbook')),
    CONSTRAINT "selection_expires_after_creation" CHECK ("expires_at" > "created_at"),
    CONSTRAINT "selection_expiry" CHECK (("state" = 'expired') = ("expired_at" IS NOT NULL))
);

CREATE TABLE "folie_event"."seat_hold" (
    "id" TEXT NOT NULL,
    "selection_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "ticket_type_id" TEXT NOT NULL,
    "email_hash" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "vat_rate_percent" DECIMAL(5,2),
    "price_rule" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "held_at" TIMESTAMPTZ(3) NOT NULL,
    "released_at" TIMESTAMPTZ(3),

    CONSTRAINT "seat_hold_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "seat_hold_count_positive" CHECK ("count" > 0),
    CONSTRAINT "seat_hold_unit_price_not_negative" CHECK ("unit_price_cents" >= 0),
    CONSTRAINT "seat_hold_vat_rate_within" CHECK ("vat_rate_percent" IS NULL OR ("vat_rate_percent" >= 0 AND "vat_rate_percent" <= 100)),
    CONSTRAINT "seat_hold_state" CHECK ("state" IN ('held', 'paying', 'converted', 'released')),
    CONSTRAINT "seat_hold_release" CHECK (("state" = 'released') = ("released_at" IS NOT NULL))
);

CREATE UNIQUE INDEX "selection_one_unclosed_per_email" ON "folie_event"."selection"("event_id", "email") WHERE "state" IN ('open', 'paying');
CREATE INDEX "selection_event_id_client_ip_hash_created_at_idx" ON "folie_event"."selection"("event_id", "client_ip_hash", "created_at");
CREATE INDEX "selection_state_expires_at_idx" ON "folie_event"."selection"("state", "expires_at");
CREATE INDEX "selection_legal_entity_id_event_id_idx" ON "folie_event"."selection"("legal_entity_id", "event_id");
CREATE INDEX "seat_hold_selection_id_idx" ON "folie_event"."seat_hold"("selection_id");
CREATE INDEX "seat_hold_session_id_email_hash_idx" ON "folie_event"."seat_hold"("session_id", "email_hash");
CREATE INDEX "seat_hold_legal_entity_id_event_id_idx" ON "folie_event"."seat_hold"("legal_entity_id", "event_id");

ALTER TABLE "folie_event"."seat_hold" ADD CONSTRAINT "seat_hold_selection_id_fkey" FOREIGN KEY ("selection_id") REFERENCES "folie_event"."selection"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."seat_hold" ADD CONSTRAINT "seat_hold_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."seat_hold" ADD CONSTRAINT "seat_hold_ticket_type_id_fkey" FOREIGN KEY ("ticket_type_id") REFERENCES "folie_event"."ticket_type"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une sélection et une garde ne s'effacent pas : elles échoient, et une garde
-- rendue garde sa ligne et sa date.
CREATE FUNCTION "folie_event"."selection_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.selection ne se supprime pas : elle échoit.';
END;
$$;

CREATE TRIGGER "selection_kept"
  BEFORE DELETE ON "folie_event"."selection"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."selection_kept"();

CREATE FUNCTION "folie_event"."seat_hold_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.seat_hold ne se supprime pas : rendez la garde.';
END;
$$;

CREATE TRIGGER "seat_hold_kept"
  BEFORE DELETE ON "folie_event"."seat_hold"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."seat_hold_kept"();
