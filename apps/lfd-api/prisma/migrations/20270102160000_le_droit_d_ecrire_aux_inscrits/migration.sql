-- LE DROIT D'ÉCRIRE AUX INSCRITS D'UNE SOIRÉE DE FOLIE EVENT —
-- documentation/folie-event/plan-outils-equipe.md, § 7.
--
-- `folie_event_messages` : envoyer un e-mail à toutes les personnes qui tiennent
-- un billet d'une séance. À part des inscrits : un message parti ne se reprend pas.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : il
-- s'accorde à l'écran (`/admin/staff-roles`), une fois ce déploiement stable.
--
-- ⚠️ Retour arrière : une valeur inutilisée reste, sans effet. Une fois
-- ACCORDÉE, une API plus ancienne ne sait plus lire le rôle qui la porte : la
-- retirer à l'écran avant de revenir en arrière
-- (`documentation/ops/runbook.md`, « Revenir en arrière »).

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_event_messages';
