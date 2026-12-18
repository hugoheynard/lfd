-- LES ACCÈS DE PORTE DE FOLIE EVENT — lot E3.1
-- documentation/folie-event/plan-e3.md, § 6.1 et § 7.
--
-- `door_access` : l'accès d'un téléphone de porte à une séance. Un responsable
-- le crée ; le serveur ne garde que l'empreinte SHA-256 du code d'ouverture
-- (128 bits, montré une fois, valable 15 minutes). Le téléphone échange ce
-- code, une seule fois, contre un secret d'appareil (256 bits) dont seule
-- l'empreinte est gardée, posée par une écriture conditionnelle
-- (`opened_at IS NULL`). Un secret au hasard plutôt qu'un HMAC : un accès se
-- coupe un par un.
--
-- Scanner jusqu'à `scan_until` (la fin de la séance, copiée à la création),
-- déposer les passages jusqu'à `deposit_until` (sept jours après). Couper
-- (`revoked_at`) éteint les deux.
--
-- `event_id`, `session_id` et `created_by` sans clé étrangère : la séance est
-- au programme, que la billetterie ne lit que par sa lecture publiée
-- (`DoorSessions`), et la fiche staff à un autre bloc.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE.
--
-- ⚠️ Additive : une table neuve. Au retour arrière, elle reste, inutilisée.

CREATE TABLE "folie_event"."door_access" (
    "id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "opening_hash" TEXT NOT NULL,
    "opening_expires_at" TIMESTAMPTZ(3) NOT NULL,
    "opened_at" TIMESTAMPTZ(3),
    "secret_hash" TEXT,
    "scan_until" TIMESTAMPTZ(3) NOT NULL,
    "deposit_until" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by" TEXT,

    CONSTRAINT "door_access_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "door_access_label_filled" CHECK (btrim("label") <> ''),
    CONSTRAINT "door_access_opening_hash_sha256" CHECK ("opening_hash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "door_access_secret_hash_sha256" CHECK ("secret_hash" IS NULL OR "secret_hash" ~ '^[0-9a-f]{64}$'),
    CONSTRAINT "door_access_opened_with_secret" CHECK (("opened_at" IS NULL) = ("secret_hash" IS NULL)),
    CONSTRAINT "door_access_opening_after_creation" CHECK ("opening_expires_at" > "created_at"),
    CONSTRAINT "door_access_deposit_after_scan" CHECK ("deposit_until" > "scan_until"),
    CONSTRAINT "door_access_revocation" CHECK (("revoked_at" IS NULL) = ("revoked_by" IS NULL))
);

CREATE UNIQUE INDEX "door_access_opening_hash_key" ON "folie_event"."door_access"("opening_hash");
CREATE INDEX "door_access_legal_entity_id_session_id_idx" ON "folie_event"."door_access"("legal_entity_id", "session_id");

CREATE FUNCTION "folie_event"."door_access_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.door_access ne se supprime pas : coupez l''accès.';
END;
$$;

CREATE TRIGGER "door_access_kept"
  BEFORE DELETE ON "folie_event"."door_access"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."door_access_kept"();
