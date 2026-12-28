-- LES BILLETS OFFERTS DE FOLIE EVENT — lot E2.4
-- documentation/folie-event/plan-e2.md, § 5.5, § 7 et § 9.
--
-- `ticket_offer` : ce que l'équipe a offert, une ligne par billet. Le motif
-- (`artist`, `press`, `partner`, `commercial`, `other`), une note, la fiche
-- staff de qui l'a offert (un identifiant opaque : `staff_users` est à un
-- autre bloc, aucune clé ne le vise), la langue de ses e-mails et la valeur :
-- le prix du tarif à l'émission, même nul. Chaque ligne porte la société.
--
-- Le billet porte la référence (`ticket.offer_id`, unique) et pas l'inverse :
-- c'est sur lui que se dit « émis par une inscription OU une offre, jamais les
-- deux », dans une seule contrainte de sa ligne, comme `registration_id`.
-- L'unicité de `offer_id` tient « une offre par billet ».
--
-- `ticket_issued_by` exigeait l'inscription ; elle admet désormais l'offre à
-- sa place. Toutes les lignes existantes ont une inscription et pas d'offre :
-- elles la tiennent déjà. Rien ne se resserre.
--
-- `ticket.cancellation_note` : le motif écrit par l'équipe qui annule un
-- billet (§ 8.2), seulement sur un billet annulé. `cancellation_reason` garde
-- ses codes (`returned_by_holder`, et désormais `cancelled_by_team`,
-- `event_cancelled`) : aucune contrainte ne les fige.
--
-- `event.offer_quota` : le nombre de billets offerts au plus, par événement ;
-- facultatif, positif.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE de `ticket_offer`.
--
-- ⚠️ Additive : une table, trois colonnes facultatives, une contrainte
-- desserrée. Au retour arrière, elles restent ; une API plus ancienne ne sait
-- pas relire un billet offert (sans inscription) : « mes billets » n'en montre
-- aucun, mais le programme n'en lit pas. Revenir en arrière après le premier
-- billet offert, c'est perdre la lecture des offerts jusqu'au retour suivant.

ALTER TABLE "folie_event"."event" ADD COLUMN "offer_quota" INTEGER;
ALTER TABLE "folie_event"."event"
  ADD CONSTRAINT "event_offer_quota_positive" CHECK ("offer_quota" IS NULL OR "offer_quota" > 0);

CREATE TABLE "folie_event"."ticket_offer" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "offered_by" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "value_cents" INTEGER NOT NULL,
    "offered_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ticket_offer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ticket_offer_reason" CHECK ("reason" IN ('artist', 'press', 'partner', 'commercial', 'other')),
    CONSTRAINT "ticket_offer_language" CHECK ("language" IN ('fr', 'en')),
    CONSTRAINT "ticket_offer_value_not_negative" CHECK ("value_cents" >= 0)
);

CREATE INDEX "ticket_offer_legal_entity_id_event_id_idx" ON "folie_event"."ticket_offer"("legal_entity_id", "event_id");

ALTER TABLE "folie_event"."ticket" ADD COLUMN "offer_id" TEXT;
ALTER TABLE "folie_event"."ticket" ADD COLUMN "cancellation_note" TEXT;
CREATE UNIQUE INDEX "ticket_offer_id_key" ON "folie_event"."ticket"("offer_id");
ALTER TABLE "folie_event"."ticket" ADD CONSTRAINT "ticket_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "folie_event"."ticket_offer"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "folie_event"."ticket" DROP CONSTRAINT "ticket_issued_by";
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_issued_by" CHECK (("registration_id" IS NULL) <> ("offer_id" IS NULL));
ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_cancellation_note" CHECK ("cancellation_note" IS NULL OR "state" = 'cancelled');

CREATE FUNCTION "folie_event"."ticket_offer_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.ticket_offer ne se supprime pas : annulez le billet offert.';
END;
$$;

CREATE TRIGGER "ticket_offer_kept"
  BEFORE DELETE ON "folie_event"."ticket_offer"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_offer_kept"();
