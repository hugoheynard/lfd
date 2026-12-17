-- RETOUR ARRIÈRE de 20261225090000_qui_peut_commander. MANUEL.
--
-- 🔴 Avant tout : le code d'avant ignore la colonne. Un article « Équipe
-- seulement », ou « Certains clients » sans réservation, redevient visible des
-- pros dès que l'ancien code tourne. Les MASQUER d'abord, à l'écran Catalogue
-- publié. La liste :
--
--   SELECT "sku", "order_access" FROM "public"."catalog_item_overrides"
--   WHERE "order_access" IN ('staff_only', 'selected_accounts');
--
-- Supprimer la colonne perd ces décisions : la laisser en base suffit, le code
-- d'avant ne la lit pas. Ce qui suit n'est utile que pour la retirer.

SET lock_timeout = '5s';

DROP TRIGGER "catalog_item_overrides_context_version" ON "public"."catalog_item_overrides";
CREATE TRIGGER "catalog_item_overrides_context_version"
  BEFORE INSERT OR DELETE OR UPDATE OF "sku", "is_hidden", "is_hidden_public", "is_featured_pro", "is_featured_public", "reserved_visibility"
  ON "public"."catalog_item_overrides"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."catalog_version_bump"();

ALTER TABLE "public"."catalog_item_overrides"
    DROP CONSTRAINT "catalog_item_overrides_order_access",
    DROP COLUMN "order_access";
