-- La sélection du jour même est jugée par la passation comme les autres
-- réglages du jour même : la changer doit monter la version des heures limites.
--
-- Le déclencheur est recréé avec la même fonction, les colonnes de la sélection
-- en plus. Aucune donnée touchée.
SET lock_timeout = '5s';

DROP TRIGGER IF EXISTS "order_cutoff_settings_context_version" ON "public"."order_cutoff_settings";

CREATE TRIGGER "order_cutoff_settings_context_version"
  BEFORE INSERT OR DELETE OR UPDATE OF "key", "same_day_public_allowed", "same_day_pro_allowed", "same_day_pro_online", "same_day_pro_without_credit", "same_day_public_selection_only", "same_day_public_operation_keys", "same_day_public_skus"
  ON "public"."order_cutoff_settings"
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."order_cutoffs_version_bump"();
