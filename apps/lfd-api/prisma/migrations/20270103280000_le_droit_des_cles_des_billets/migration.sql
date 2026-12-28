-- LE DROIT DES CLÉS DES BILLETS DE FOLIE EVENTS —
-- documentation/folie-event/plan-cles-des-billets.md, § 5 et § 7.
--
-- `folie_event_keys` : voir, changer et retirer les clés qui signent les billets
-- et les liens. À part des réglages, et sans mur par société : retirer une clé
-- annule les billets ou les liens de toutes les sociétés.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : il
-- s'accorde à l'écran (`/admin/staff-roles`), une fois ce déploiement stable.
--
-- ⚠️ Retour arrière : une valeur inutilisée reste, sans effet. Une fois
-- ACCORDÉE, une API plus ancienne ne sait plus lire le rôle qui la porte : la
-- retirer à l'écran avant de revenir en arrière
-- (`documentation/ops/runbook.md`, « Revenir en arrière »).

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_keys';
