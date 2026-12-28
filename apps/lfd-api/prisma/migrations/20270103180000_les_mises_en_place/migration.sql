-- LES MISES EN PLACE : l'espace d'un côté, ses tables de l'autre
-- (`documentation/folie-event/plan-mises-en-place.md`, § 3).
--
-- Les tables déjà dessinées deviennent la « Mise en place de base » de leur espace, archivé
-- compris. Son identifiant est celui de l'espace : unique dans une table neuve, et le SQL
-- n'en invente pas. La colonne remplacée part dans le même passage : le plan de table n'a
-- jamais été déployé (vérifié le 2026-12-24), aucune API en service ne la lit.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu. Il perd toute autre
-- mise en place, et les archivées : les sauvegarder avant.
--   ALTER TABLE "seating"."room" ADD COLUMN "tables" JSONB NOT NULL DEFAULT '[]';
--   UPDATE "seating"."room" r SET "tables" = s."tables" FROM "seating"."setup" s
--    WHERE s."id" = r."id" AND s."archived_at" IS NULL;
--   ALTER TABLE "seating"."room" ALTER COLUMN "tables" DROP DEFAULT;
--   DROP TABLE "seating"."setup";
-- Le `setupId` des espaces des plans peut rester : l'ancien code l'ignore.

CREATE TABLE "seating"."setup" (
    "id" TEXT NOT NULL,
    "room_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tables" JSONB NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "setup_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "setup_tables_are_a_list" CHECK (jsonb_typeof("tables") = 'array')
);

CREATE INDEX "setup_room_id_idx" ON "seating"."setup"("room_id");

-- Deux mises en place en service du même espace ne portent pas le même nom.
CREATE UNIQUE INDEX "setup_one_name_in_service" ON "seating"."setup"("room_id", "name")
  WHERE "archived_at" IS NULL;

ALTER TABLE "seating"."setup"
  ADD CONSTRAINT "setup_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "seating"."room"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

INSERT INTO "seating"."setup" ("id", "room_id", "name", "tables")
SELECT "id", "id", 'Mise en place de base', "tables"
  FROM "seating"."room"
 WHERE "tables" <> '[]'::jsonb;

ALTER TABLE "seating"."room" DROP COLUMN "tables";

-- Les plans déjà ouverts : on ne sait pas de quelle mise en place ils viennent.
UPDATE "seating"."plan"
   SET "spaces" = (
         SELECT jsonb_agg(space || '{"setupId": null}'::jsonb ORDER BY position)
           FROM jsonb_array_elements("spaces") WITH ORDINALITY AS held(space, position)
       );
