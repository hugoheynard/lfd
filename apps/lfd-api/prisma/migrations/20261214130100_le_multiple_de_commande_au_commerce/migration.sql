-- LE MULTIPLE DE COMMANDE AU COMMERCE — lot X2 de `documentation/catalogue/plan-multiple-de-commande.md`.
--
-- Le miroir du catalogue reçoit le multiple EFFECTIF de chaque déclinaison
-- (fil v20), par audience, en pièces. Le devis, la passation, la révision et
-- le panier récurrent le lisent (X3).
--
-- Le déclencheur des versions de `catalog_items` est redéfini AVEC les deux
-- colonnes : l'instantané du catalogue en mémoire les lit, et une écriture
-- qui ne bumperait pas la version servirait un multiple périmé.
--
-- ADDITIF : deux colonnes nullables. `NULL` = aucun multiple pour cette
-- audience — y compris pour un article reçu avant le fil v20, que la prochaine
-- émission de la fiche remplit.
--
-- Retour arrière : redéfinir le déclencheur sans elles, puis supprimer les
-- deux colonnes (seul ce plan les lit).

SET lock_timeout = '5s';

ALTER TABLE "public"."catalog_items"
  ADD COLUMN "pro_order_multiple" INTEGER,
  ADD COLUMN "public_order_multiple" INTEGER;

DROP TRIGGER IF EXISTS "catalog_items_context_version" ON "public"."catalog_items";

CREATE TRIGGER "catalog_items_context_version"
  BEFORE INSERT OR DELETE OR UPDATE OF "sku", "product_id", "product_sku", "name", "category_id", "price_millicents", "is_default", "position", "vat_rate_percent", "pro_price_per_kg_millicents", "public_price_per_kg_ttc_cents", "sale_unit", "weight_min_grams", "weight_step_grams", "pro_min_quantity", "public_min_quantity", "pro_order_multiple", "public_order_multiple", "public_by_context", "allergens", "allergen_labels", "allergens_precautionary", "allergen_texts", "note", "name_translations", "note_translations", "image_url", "image_alt", "image_width", "image_height", "image_focal_x", "image_focal_y", "thumbnail_url", "thumbnail_alt", "thumbnail_width", "thumbnail_height", "thumbnail_focal_x", "thumbnail_focal_y", "order_limit_days_before", "order_limit_time", "order_limit_grace_minutes", "withdrawn_at", "operation_only", "product_name", "custom_recipe", "detached_from_sku", "detached_from_variant_sku", "audience", "public_review_pending", "pro_review_pending", "order_limit_staff_may_exceed", "description", "description_translations"
  ON "public"."catalog_items"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."catalog_version_bump"();
