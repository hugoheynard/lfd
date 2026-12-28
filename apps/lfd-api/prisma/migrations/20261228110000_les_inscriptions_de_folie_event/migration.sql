-- LES INSCRIPTIONS ET LES BILLETS DE FOLIE EVENT — lot E2.2
-- documentation/folie-event/plan-e2.md, § 5.2, § 5.4, § 5.6 et § 9.
--
-- `registration` : une personne, une séance, ses billets. `request_id` est
-- unique : une demande rejouée se retrouve et ne refait rien ; son empreinte
-- (`request_fingerprint`) refuse le même identifiant envoyé avec un autre
-- contenu. L'e-mail est rangé en minuscules, et la base le tient.
--
-- `ticket` : un billet par place. Il garde une COPIE de ce qu'il doit dire à
-- son émission (colonnes `print_*`) : corriger la fiche ensuite ne change pas
-- un billet émis. `valid → cancelled` ; la date et le motif d'annulation
-- existent si et seulement si le billet est annulé.
--
-- Chaque table porte la société : le mur se pose dans le `where`. Les clés
-- étrangères restent dans le schéma `folie_event`, en RESTRICT : le billet
-- vers son inscription, sa séance et son tarif. Une séance et un tarif se
-- retirent par `archived_at`, jamais par DELETE : la clé ne gêne aucun geste
-- du programme.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE sur les deux tables.
-- (`TRUNCATE` des bases de test ne déclenche pas un trigger `FOR EACH ROW`.)
--
-- Le billet est émis par une inscription ; une offre de l'équipe en émettra
-- aussi (E2.4). `registration_id` est donc déjà facultatif, et
-- `ticket_issued_by` exige aujourd'hui l'inscription : E2.4 l'élargira à
-- « une inscription ou une offre, jamais les deux » en ajoutant sa colonne,
-- sans rien resserrer.
--
-- ⚠️ Additive : deux tables neuves, deux fonctions, deux déclencheurs. Au
-- retour arrière, elles restent, sans gêner une API qui ne les connaît pas.

CREATE TABLE "folie_event"."registration" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "request_fingerprint" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "registered_at" TIMESTAMPTZ(3) NOT NULL,
    "reminded_at" TIMESTAMPTZ(3),

    CONSTRAINT "registration_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "registration_email_lowercase" CHECK ("email" = lower("email")),
    CONSTRAINT "registration_language" CHECK ("language" IN ('fr', 'en'))
);

CREATE TABLE "folie_event"."ticket" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "ticket_type_id" TEXT NOT NULL,
    "registration_id" TEXT,
    "holder_name" TEXT NOT NULL,
    "holder_email" TEXT NOT NULL,
    "print_legal_entity_name" TEXT NOT NULL,
    "print_event_title" JSONB NOT NULL,
    "print_starts_at" TIMESTAMPTZ(3) NOT NULL,
    "print_venue_name" TEXT,
    "print_ticket_type_name" JSONB NOT NULL,
    "print_price_cents" INTEGER NOT NULL,
    "print_mention" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancellation_reason" TEXT,

    CONSTRAINT "ticket_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ticket_code_format" CHECK ("code" ~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$'),
    CONSTRAINT "ticket_holder_email_lowercase" CHECK ("holder_email" = lower("holder_email")),
    CONSTRAINT "ticket_print_price_not_negative" CHECK ("print_price_cents" >= 0),
    CONSTRAINT "ticket_print_mention" CHECK ("print_mention" IN ('free', 'invitation')),
    CONSTRAINT "ticket_state" CHECK ("state" IN ('valid', 'cancelled')),
    CONSTRAINT "ticket_cancellation" CHECK (
        ("state" = 'cancelled') = ("cancelled_at" IS NOT NULL)
        AND ("cancelled_at" IS NULL) = ("cancellation_reason" IS NULL)
    ),
    CONSTRAINT "ticket_issued_by" CHECK ("registration_id" IS NOT NULL)
);

CREATE UNIQUE INDEX "registration_request_id_key" ON "folie_event"."registration"("request_id");
CREATE INDEX "registration_legal_entity_id_event_id_idx" ON "folie_event"."registration"("legal_entity_id", "event_id");
CREATE INDEX "registration_session_id_email_idx" ON "folie_event"."registration"("session_id", "email");
CREATE UNIQUE INDEX "ticket_code_key" ON "folie_event"."ticket"("code");
CREATE INDEX "ticket_legal_entity_id_event_id_idx" ON "folie_event"."ticket"("legal_entity_id", "event_id");
CREATE INDEX "ticket_session_id_holder_email_idx" ON "folie_event"."ticket"("session_id", "holder_email");
CREATE INDEX "ticket_registration_id_idx" ON "folie_event"."ticket"("registration_id");
CREATE INDEX "ticket_ticket_type_id_idx" ON "folie_event"."ticket"("ticket_type_id");

ALTER TABLE "folie_event"."ticket" ADD CONSTRAINT "ticket_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "folie_event"."registration"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."ticket" ADD CONSTRAINT "ticket_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."ticket" ADD CONSTRAINT "ticket_ticket_type_id_fkey" FOREIGN KEY ("ticket_type_id") REFERENCES "folie_event"."ticket_type"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Une inscription et un billet ne s'effacent pas : un billet s'annule, et
-- garde sa ligne, sa date et son motif.
CREATE FUNCTION "folie_event"."registration_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.registration ne se supprime pas : ses billets s''annulent.';
END;
$$;

CREATE TRIGGER "registration_kept"
  BEFORE DELETE ON "folie_event"."registration"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."registration_kept"();

CREATE FUNCTION "folie_event"."ticket_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.ticket ne se supprime pas : annulez le billet.';
END;
$$;

CREATE TRIGGER "ticket_kept"
  BEFORE DELETE ON "folie_event"."ticket"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_kept"();
