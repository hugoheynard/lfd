-- LES VAGUES DE PRODUCTION — lot S1 de `documentation/fournil/plan-tranches-nommees.md`.
--
-- Un troisième mode de tranches, `waves` (décidé par Hugo le 2026-12-14) : des
-- tranches NOMMÉES (« Matin », « Après-midi »), chacune avec une heure de
-- début. Le rangement est celui du mode fixe, sur ces heures.
--
-- ADDITIVE : une colonne nullable `waves` (`[{ "label", "startsAt" }]`, triée
-- par heure, jugée par l'agrégat), aucun remplissage ; le CHECK du mode
-- s'ÉLARGIT à `waves` — aucune ligne existante ne peut le violer.
--
-- Retour arrière, tant qu'aucune ligne n'est en mode `waves` :
--   ALTER TABLE "production"."production_tranche_settings"
--     DROP CONSTRAINT "production_tranche_settings_mode",
--     ADD CONSTRAINT "production_tranche_settings_mode" CHECK ("mode" IN ('fixed', 'computed')),
--     DROP COLUMN "waves";

SET lock_timeout = '5s';

ALTER TABLE "production"."production_tranche_settings"
  ADD COLUMN "waves" JSONB,
  DROP CONSTRAINT "production_tranche_settings_mode",
  ADD CONSTRAINT "production_tranche_settings_mode"
    CHECK ("mode" IN ('fixed', 'computed', 'waves'));
