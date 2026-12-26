-- Le jour même des particuliers, limité à une sélection (décidé par Hugo le
-- 2026-12-26) : des opérations, des articles désignés un par un, ou les deux.
--
-- Additive : le défaut garde le comportement en place, tout ce que les
-- particuliers peuvent commander. L'ancien code n'écrit ni ne lit ces colonnes.
ALTER TABLE "order_cutoff_settings"
  ADD COLUMN "same_day_public_selection_only" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "same_day_public_operation_keys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "same_day_public_skus" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
