-- QUI PEUT COMMANDER UN ARTICLE — Gestion Boutique › Catalogue publié
-- (Hugo, 2026-12-17 ; `documentation/catalogue/plan-qui-peut-commander.md`).
--
-- Une colonne NULLABLE, sans défaut et sans report : NULL veut dire « jamais
-- décidé ici », et le code lit alors la case « sur mesure » du référentiel et
-- les réservations, comme avant. Aucun article ne change de visibilité au
-- déploiement.
--
-- Le déclencheur du numéro `catalog` liste ses colonnes : il est recréé avec
-- la nouvelle, dans la même transaction — sans quoi un article fermé resterait
-- servi par l'instantané en mémoire.
--
-- ADDITIVE. Retour arrière : `prisma/rollback/20261225090000_qui_peut_commander.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."catalog_item_overrides"
    ADD COLUMN "order_access" TEXT,
    ADD CONSTRAINT "catalog_item_overrides_order_access"
        CHECK ("order_access" IN ('everyone', 'selected_accounts', 'staff_only'));

DROP TRIGGER "catalog_item_overrides_context_version" ON "public"."catalog_item_overrides";
CREATE TRIGGER "catalog_item_overrides_context_version"
  BEFORE INSERT OR DELETE OR UPDATE OF "sku", "is_hidden", "is_hidden_public", "is_featured_pro", "is_featured_public", "reserved_visibility", "order_access"
  ON "public"."catalog_item_overrides"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."catalog_version_bump"();
