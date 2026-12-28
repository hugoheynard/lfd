-- LE DROIT DE LA PORTE DE FOLIE EVENT — lot E3.0
-- documentation/folie-event/plan-e3.md, § 3 (question 2) et § 11.
--
-- `folie_event_door` : ouvrir et couper l'accès d'un téléphone de porte pour
-- une séance, voir le compteur. À part des inscrits : tenir la porte n'ouvre
-- pas la liste des e-mails.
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

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_door';
