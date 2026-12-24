-- CHAQUE RÉVISION DES TEXTES DE LA PLATEFORME SE GARDE
-- documentation/legal/cgv-par-audience.md, « Les révisions gardées »
--
-- Une commande note la révision des CGV acceptée, mais corriger un texte remplaçait
-- le précédent : la révision notée ne se relisait plus. Chaque texte écrit s'ajoute
-- ici, dans la transaction qui l'écrit.
--
-- ADDITIVE : une table neuve, aucune donnée réécrite. Un déclencheur et pas du code :
-- la migration joue avant la nouvelle version de l'API, et ce que l'ancienne écrit
-- entre les deux se garde aussi.
--
-- La clé est un rang, pas (texte, révision) : un bloc effacé puis réécrit repart à 1,
-- et l'historique ne doit jamais empêcher une correction. Le texte d'une commande est
-- la dernière ligne de sa révision écrite avant elle.

CREATE TABLE "public"."platform_content_revisions" (
    "id" BIGSERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "written_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "platform_content_revisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "platform_content_revisions_key_revision_idx"
  ON "public"."platform_content_revisions"("key", "revision");

-- `updated_at` est sans fuseau, en UTC : c'est ainsi que Prisma l'écrit.
CREATE FUNCTION "public"."platform_content_keep_revision"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "public"."platform_content_revisions" ("key", "revision", "content", "written_at")
  VALUES (NEW."key", NEW."revision", NEW."content", NEW."updated_at" AT TIME ZONE 'UTC');
  RETURN NULL;
END;
$$;

-- Corriger l'auteur ou une date n'est pas une révision : rien ne s'ajoute.
CREATE TRIGGER "platform_content_keep_inserted"
  AFTER INSERT ON "public"."platform_content"
  FOR EACH ROW EXECUTE FUNCTION "public"."platform_content_keep_revision"();

CREATE TRIGGER "platform_content_keep_updated"
  AFTER UPDATE ON "public"."platform_content"
  FOR EACH ROW
  WHEN (OLD."content" IS DISTINCT FROM NEW."content" OR OLD."revision" IS DISTINCT FROM NEW."revision")
  EXECUTE FUNCTION "public"."platform_content_keep_revision"();

-- Les textes en vigueur. Après les déclencheurs, dont la création retient les
-- écritures jusqu'à la fin : aucune ne passe entre la reprise et eux.
INSERT INTO "public"."platform_content_revisions" ("key", "revision", "content", "written_at")
SELECT "key", "revision", "content", "updated_at" AT TIME ZONE 'UTC'
  FROM "public"."platform_content";

-- `TRUNCATE` n'est pas visé, comme pour `legal_document_files` : la remise à zéro
-- des e2e en a besoin, et aucun chemin ne le fait en production.
CREATE FUNCTION "public"."platform_content_revisions_never_rewritten"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Une révision de texte ne se réécrit pas et ne se supprime pas : des commandes la citent (platform_content_revisions %).', OLD."id"
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER "platform_content_revisions_never_rewritten"
  BEFORE UPDATE OR DELETE ON "public"."platform_content_revisions"
  FOR EACH ROW EXECUTE FUNCTION "public"."platform_content_revisions_never_rewritten"();
