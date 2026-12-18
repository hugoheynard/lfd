-- LES PASSAGES DE LA PORTE DE FOLIE EVENT — lot E3.3b
-- documentation/folie-event/plan-e3.md, § 2, § 6.2, § 6.3 et § 6.5.
--
-- 🔴 RETOUR ARRIÈRE. Le code d'avant E3.3a lit un billet `used` en 500 (son
-- mapper refuse tout état autre que `valid` et `cancelled`). Revenir en
-- arrière, c'est revenir à E3.3a au plus loin, jamais avant, dès qu'un
-- billet est entré. Les tables et colonnes ajoutées ici restent ; le code
-- d'E3.3a les ignore.
--
-- Le billet gagne l'état `used` (entré à la porte), avec l'heure du serveur
-- à sa première entrée et le passage qui l'a faite : nulles ensemble, et
-- posées si et seulement si le billet est entré. La contrainte `ticket_state`
-- s'élargit sans fenêtre : la nouvelle est posée `NOT VALID` puis validée
-- (sans réécrire la table, sous un verrou qui laisse lire et écrire), avant
-- que l'ancienne ne parte et que la nouvelle ne prenne son nom.
-- `ticket_cancellation` reste juste : `used` n'a pas de date d'annulation.
--
-- `door_passage` : le registre des passages. Un passage est un FAIT : le
-- téléphone a laissé entrer, le serveur l'enregistre toujours et le classe.
-- Clé primaire `(access_id, client_id)` : le téléphone crée `client_id`, un
-- lot rejoué ne double rien. `ticket_id` SANS clé étrangère : un identifiant
-- inconnu est un fait `unknown`, il ne fait pas échouer le lot. `device_at`
-- est l'heure dite par le téléphone, gardée pour l'affichage ; rien ne se
-- décide dessus. Chaque passage prend son numéro de changement au commit,
-- par le même déclencheur différé que les billets (§ 6.4).
--
-- `door_presence` : le compteur d'une séance, tenu dans la transaction du
-- lot. Présents = entrées avec billet + entrées sans billet − sorties.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE des deux tables.

ALTER TABLE "folie_event"."ticket" ADD COLUMN "first_entry_at" TIMESTAMPTZ(3);
ALTER TABLE "folie_event"."ticket" ADD COLUMN "first_entry_passage" TEXT;

ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_state_with_entry" CHECK ("state" IN ('valid', 'used', 'cancelled')) NOT VALID;
ALTER TABLE "folie_event"."ticket" VALIDATE CONSTRAINT "ticket_state_with_entry";
ALTER TABLE "folie_event"."ticket" DROP CONSTRAINT "ticket_state";
ALTER TABLE "folie_event"."ticket" RENAME CONSTRAINT "ticket_state_with_entry" TO "ticket_state";

ALTER TABLE "folie_event"."ticket"
  ADD CONSTRAINT "ticket_first_entry" CHECK (
    ("first_entry_at" IS NULL) = ("first_entry_passage" IS NULL)
    AND ("state" = 'used') = ("first_entry_at" IS NOT NULL)
  ) NOT VALID;
ALTER TABLE "folie_event"."ticket" VALIDATE CONSTRAINT "ticket_first_entry";

CREATE TABLE "folie_event"."door_passage" (
    "access_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ticket_id" TEXT,
    "outcome" TEXT NOT NULL,
    "device_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "after_service" BOOLEAN NOT NULL,
    "rev" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "door_passage_pkey" PRIMARY KEY ("access_id", "client_id"),
    CONSTRAINT "door_passage_kind" CHECK ("kind" IN ('ticket_entry', 'walk_in', 'exit')),
    CONSTRAINT "door_passage_outcome" CHECK (
        ("kind" = 'ticket_entry' AND "outcome" IN ('admitted', 'duplicate', 'cancelled', 'foreign', 'unknown'))
        OR ("kind" = 'walk_in' AND "outcome" = 'walk_in')
        OR ("kind" = 'exit' AND "outcome" = 'exit')
    ),
    CONSTRAINT "door_passage_ticket" CHECK ("ticket_id" IS NULL OR "kind" = 'ticket_entry')
);

CREATE INDEX "door_passage_session_id_rev_idx" ON "folie_event"."door_passage"("session_id", "rev");

CREATE FUNCTION "folie_event"."door_passage_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.door_passage ne se supprime pas : le registre de la porte est le journal de ce qui s''est passé.';
END;
$$;

CREATE TRIGGER "door_passage_kept"
  BEFORE DELETE ON "folie_event"."door_passage"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."door_passage_kept"();

-- Le numéro de changement d'un passage, au commit, comme celui d'un billet :
-- la ligne du curseur reste le dernier verrou de la transaction.
CREATE FUNCTION "folie_event"."door_passage_rev"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  next_rev BIGINT;
BEGIN
  INSERT INTO "folie_event"."door_session_rev" ("session_id", "legal_entity_id", "rev")
  VALUES (NEW."session_id", NEW."legal_entity_id", 1)
  ON CONFLICT ("session_id") DO UPDATE SET "rev" = "door_session_rev"."rev" + 1
  RETURNING "rev" INTO next_rev;
  UPDATE "folie_event"."door_passage" SET "rev" = next_rev
   WHERE "access_id" = NEW."access_id" AND "client_id" = NEW."client_id";
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "door_passage_rev_recorded"
  AFTER INSERT ON "folie_event"."door_passage"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."door_passage_rev"();

CREATE TABLE "folie_event"."door_presence" (
    "session_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "ticket_entries" INTEGER NOT NULL DEFAULT 0,
    "walk_ins" INTEGER NOT NULL DEFAULT 0,
    "exits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "door_presence_pkey" PRIMARY KEY ("session_id"),
    CONSTRAINT "door_presence_not_negative" CHECK (
        "ticket_entries" >= 0 AND "walk_ins" >= 0 AND "exits" >= 0
    )
);

CREATE FUNCTION "folie_event"."door_presence_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.door_presence ne se supprime pas : le compteur de la porte est tenu par ses passages.';
END;
$$;

CREATE TRIGGER "door_presence_kept"
  BEFORE DELETE ON "folie_event"."door_presence"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."door_presence_kept"();
