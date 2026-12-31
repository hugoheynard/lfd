-- La photo propre d'une déclinaison : son ouverture, sa vignette
-- (`documentation/catalogue/les-declinaisons.md`, « Les photos »).
--
-- Additive : une table neuve et vide. Une déclinaison sans ligne suit la fiche,
-- ce que toutes font aujourd'hui.
--
-- La clé `(variant_id, role)` rend deux ouvertures inexprimables. Le CHECK borne
-- aux deux usages que la boutique montre. Aucune clé étrangère vers la
-- médiathèque : entre deux blocs, l'URL est la référence.
--
-- Les déclencheurs font monter le numéro `pim` : sans eux, le détail d'une fiche
-- servi en cache garderait l'ancienne photo.
--
-- Retour arrière : `DROP TABLE "pim"."variant_media"` (perd les photos saisies).

-- La clé étrangère verrouille brièvement `product_variant` : abandonner plutôt
-- que de faire attendre les écritures derrière une transaction longue.
SET lock_timeout = '5s';

CREATE TABLE "pim"."variant_media" (
    "variant_id" TEXT NOT NULL,
    "role" "pim"."MediaRole" NOT NULL,
    "media_url" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "variant_media_pkey" PRIMARY KEY ("variant_id", "role"),
    CONSTRAINT "variant_media_showcased_role" CHECK ("role" IN ('hero', 'thumbnail'))
);

CREATE INDEX "variant_media_media_url_idx" ON "pim"."variant_media"("media_url");

ALTER TABLE "pim"."variant_media" ADD CONSTRAINT "variant_media_variant_id_fkey"
  FOREIGN KEY ("variant_id") REFERENCES "pim"."product_variant"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TRIGGER "variant_media_pim_change_insert" AFTER INSERT ON "pim"."variant_media"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "pim"."record_pim_change"();
CREATE TRIGGER "variant_media_pim_change_update" AFTER UPDATE ON "pim"."variant_media"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "pim"."record_pim_change"();
CREATE TRIGGER "variant_media_pim_change_delete" AFTER DELETE ON "pim"."variant_media"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "pim"."record_pim_change"();
