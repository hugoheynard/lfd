-- LE DROIT DES COMPTES D'ENCAISSEMENT — lot E4.0
-- documentation/folie-event/plan-e4.md, § 6 et § 11.
--
-- `payment_accounts` : rattacher un compte d'encaissement par carte à une
-- société. Rattacher décide QUI encaisse pour une société : à part de
-- `card_payments`, qui ne fait que suivre et rembourser.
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

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'payment_accounts';
