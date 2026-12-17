-- LES DROITS DE FOLIE EVENT — lot E1.0
-- documentation/folie-event/plan-e1.md, § 6–7.
--
-- `folie_event_programme` : les événements, rendez-vous, lieux et thèmes des
-- sociétés qu'on gère. `folie_event_settings` : qui gère quelle société.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Les deux s'accordent à l'écran (`/admin/staff-roles`), une fois ce
-- déploiement stable.
--
-- Les valeurs d'enum ne sont employées par rien dans cette migration : Postgres
-- refuse seulement de s'en servir dans la transaction qui les ajoute.
--
-- ⚠️ Retour arrière : les valeurs inutilisées restent, sans effet. Une fois
-- ACCORDÉES, en revanche, une API plus ancienne ne sait plus lire le rôle qui
-- les porte : les retirer à l'écran avant de revenir en arrière
-- (`documentation/ops/runbook.md`, « Revenir en arrière »).

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_programme';
ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_settings';
