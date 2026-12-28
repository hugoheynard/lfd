-- LES DROITS DES REMBOURSEMENTS ET DE L'EXPORT FISCAL DE FOLIE EVENT — lot E5.0
-- documentation/folie-event/plan-e5.md, § 3 bis (q1) et § 6.5.
--
-- `folie_event_refunds` : rembourser un billet ou une commande, valider les
-- demandes, suivre une annulation. Rendre de l'argent est à part du programme.
-- `folie_event_fiscal` : l'export fiscal des billets d'une société, qui
-- contient des noms.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Ils s'accordent à l'écran (`/admin/staff-roles`), une fois ce déploiement stable.
--
-- Les valeurs d'enum ne sont employées par rien dans cette migration : Postgres
-- refuse seulement de s'en servir dans la transaction qui les ajoute.
--
-- ⚠️ Retour arrière : une valeur inutilisée reste, sans effet. Une fois
-- ACCORDÉE, en revanche, une API plus ancienne ne sait plus lire le rôle qui
-- la porte : la retirer à l'écran avant de revenir en arrière
-- (`documentation/ops/runbook.md`, « Revenir en arrière »).

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_refunds';
ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_fiscal';
