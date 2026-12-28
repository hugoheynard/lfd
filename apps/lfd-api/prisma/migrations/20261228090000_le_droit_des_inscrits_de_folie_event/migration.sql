-- LE DROIT DES INSCRITS DE FOLIE EVENT — lot E2.0
-- documentation/folie-event/plan-e2.md, § 3 (question 4) et § 10.
--
-- `folie_event_guests` : la liste des inscrits d'une soirée, avec leurs noms
-- et leurs e-mails. À part du programme : préparer les affiches n'ouvre pas
-- une liste d'adresses.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Il s'accorde à l'écran (`/admin/staff-roles`), une fois ce déploiement stable.
--
-- La valeur d'enum n'est employée par rien dans cette migration : Postgres
-- refuse seulement de s'en servir dans la transaction qui l'ajoute.
--
-- ⚠️ Retour arrière : la valeur inutilisée reste, sans effet. Une fois
-- ACCORDÉE, en revanche, une API plus ancienne ne sait plus lire le rôle qui
-- la porte : la retirer à l'écran avant de revenir en arrière
-- (`documentation/ops/runbook.md`, « Revenir en arrière »).

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_guests';
