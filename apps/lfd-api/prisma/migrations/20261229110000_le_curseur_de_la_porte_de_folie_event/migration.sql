-- LE CURSEUR DE LA PORTE DE FOLIE EVENT — lot E3.2
-- documentation/folie-event/plan-e3.md, § 6.4.
--
-- Le téléphone de la porte demande « ce qui a changé depuis le numéro n ».
-- Un compteur par séance, `door_session_rev` : chaque changement d'un billet
-- prend `rev + 1` dans SA transaction, par `INSERT … ON CONFLICT DO UPDATE`.
-- La ligne reste verrouillée jusqu'au commit : deux changements d'une séance
-- deviennent visibles dans l'ordre de leurs numéros, et un curseur ne saute
-- jamais un changement. Une séquence ne le garantirait pas (un petit numéro
-- peut devenir visible après un grand).
--
-- Rien ne s'écrit à la main, et le numéro se prend AU COMMIT : un déclencheur
-- de contrainte différé (`DEFERRABLE INITIALLY DEFERRED`), après chaque billet
-- émis et chaque changement de `state`, prend le numéro puis écrit
-- `ticket.door_rev`. La ligne du curseur est ainsi le DERNIER verrou de toute
-- transaction, quel que soit le chemin : la jauge, les billets, puis le
-- curseur. Pris à l'écriture du billet, il se croisait avec la jauge (rendre
-- un billet : billet → curseur → jauge ; s'inscrire : jauge → curseur).
-- L'UPDATE de `door_rev` ne touche pas `state` : il ne redéclenche rien.
--
-- `door_rev = 0` veut dire « pas encore numéroté, transaction en cours » : le
-- déclencheur différé tourne avant le commit, donc un 0 n'est jamais commité
-- et `changes` ne le voit jamais. Pas de CHECK `door_rev > 0` : une CHECK
-- n'est pas différable, elle refuserait l'insertion elle-même.
--
-- Rien ne s'efface : un déclencheur refuse tout DELETE de `door_session_rev`.
--
-- ⚠️ Additive : une table, une colonne à défaut constant, des déclencheurs.
-- Au retour arrière, l'ancien code ignore la colonne ; les déclencheurs
-- continuent de numéroter, sans rien refuser.

CREATE TABLE "folie_event"."door_session_rev" (
    "session_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "rev" BIGINT NOT NULL,

    CONSTRAINT "door_session_rev_pkey" PRIMARY KEY ("session_id"),
    CONSTRAINT "door_session_rev_positive" CHECK ("rev" > 0)
);

CREATE FUNCTION "folie_event"."door_session_rev_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.door_session_rev ne se supprime pas : le curseur de la porte ne revient jamais en arrière.';
END;
$$;

CREATE TRIGGER "door_session_rev_kept"
  BEFORE DELETE ON "folie_event"."door_session_rev"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."door_session_rev_kept"();

ALTER TABLE "folie_event"."ticket" ADD COLUMN "door_rev" BIGINT NOT NULL DEFAULT 0;

CREATE FUNCTION "folie_event"."ticket_door_rev"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  next_rev BIGINT;
BEGIN
  INSERT INTO "folie_event"."door_session_rev" ("session_id", "legal_entity_id", "rev")
  VALUES (NEW."session_id", NEW."legal_entity_id", 1)
  ON CONFLICT ("session_id") DO UPDATE SET "rev" = "door_session_rev"."rev" + 1
  RETURNING "rev" INTO next_rev;
  UPDATE "folie_event"."ticket" SET "door_rev" = next_rev WHERE "id" = NEW."id";
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "ticket_door_rev_issued"
  AFTER INSERT ON "folie_event"."ticket"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_door_rev"();

CREATE CONSTRAINT TRIGGER "ticket_door_rev_changed"
  AFTER UPDATE OF "state" ON "folie_event"."ticket"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD."state" IS DISTINCT FROM NEW."state")
  EXECUTE FUNCTION "folie_event"."ticket_door_rev"();

-- La numérotation des billets émis avant les déclencheurs, séance par séance,
-- à la suite de ce que les déclencheurs auraient déjà numéroté entre-temps.
WITH "numbered" AS (
  SELECT "id", "session_id", "legal_entity_id",
         row_number() OVER (PARTITION BY "session_id" ORDER BY "issued_at", "id") AS "n"
    FROM "folie_event"."ticket"
   WHERE "door_rev" = 0
),
"sized" AS (
  SELECT "session_id", min("legal_entity_id") AS "legal_entity_id", count(*) AS "added"
    FROM "numbered"
   GROUP BY "session_id"
),
"counters" AS (
  INSERT INTO "folie_event"."door_session_rev" ("session_id", "legal_entity_id", "rev")
  SELECT "session_id", "legal_entity_id", "added" FROM "sized"
  ON CONFLICT ("session_id") DO UPDATE SET "rev" = "door_session_rev"."rev" + EXCLUDED."rev"
  RETURNING "session_id", "rev"
)
UPDATE "folie_event"."ticket" AS t
   SET "door_rev" = c."rev" - s."added" + n."n"
  FROM "numbered" n
  JOIN "sized" s ON s."session_id" = n."session_id"
  JOIN "counters" c ON c."session_id" = n."session_id"
 WHERE t."id" = n."id";

CREATE INDEX "ticket_session_id_door_rev_idx" ON "folie_event"."ticket"("session_id", "door_rev");
