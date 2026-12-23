-- Les messages de l'équipe aux inscrits d'une séance de Folie Event :
-- documentation/folie-event/plan-outils-equipe.md, § 7.
--
-- `event_message` : ce qui a été écrit, par qui, quand. Le texte ne se réécrit
-- pas et la ligne ne s'efface pas (déclencheurs) : c'est la trace de ce que des
-- gens ont reçu. Seules la séance (un report) et la fin de l'envoi avancent.
--
-- `event_message_recipient` : une adresse déjà servie, par son empreinte
-- SHA-256, jamais en clair. Elle fait la reprise de l'envoi et son compte.

CREATE TABLE "folie_event"."event_message" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "subject_fr" TEXT NOT NULL,
    "body_fr" TEXT NOT NULL,
    "subject_en" TEXT,
    "body_en" TEXT,
    "sent_by" TEXT NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "event_message_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_message_english_whole" CHECK (("subject_en" IS NULL) = ("body_en" IS NULL))
);

CREATE INDEX "event_message_legal_entity_id_event_id_idx"
  ON "folie_event"."event_message"("legal_entity_id", "event_id");
CREATE INDEX "event_message_finished_at_sent_at_idx"
  ON "folie_event"."event_message"("finished_at", "sent_at");

ALTER TABLE "folie_event"."event_message"
  ADD CONSTRAINT "event_message_session_id_fkey" FOREIGN KEY ("session_id")
  REFERENCES "folie_event"."session"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TABLE "folie_event"."event_message_recipient" (
    "message_id" TEXT NOT NULL,
    "address_print" TEXT NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "event_message_recipient_pkey" PRIMARY KEY ("message_id", "address_print")
);

ALTER TABLE "folie_event"."event_message_recipient"
  ADD CONSTRAINT "event_message_recipient_message_id_fkey" FOREIGN KEY ("message_id")
  REFERENCES "folie_event"."event_message"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "folie_event"."event_message_is_kept"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'un message parti aux inscrits ne s''efface pas (%)', OLD."id";
  END IF;
  IF (NEW."id", NEW."legal_entity_id", NEW."event_id", NEW."subject_fr", NEW."body_fr",
      NEW."subject_en", NEW."body_en", NEW."sent_by", NEW."sent_at")
     IS DISTINCT FROM
     (OLD."id", OLD."legal_entity_id", OLD."event_id", OLD."subject_fr", OLD."body_fr",
      OLD."subject_en", OLD."body_en", OLD."sent_by", OLD."sent_at") THEN
    RAISE EXCEPTION 'un message parti aux inscrits ne se réécrit pas (%)', OLD."id";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "event_message_is_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."event_message"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."event_message_is_kept"();
