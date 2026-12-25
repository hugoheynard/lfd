-- LE DROIT DES CADEAUX DE COMMANDE
-- documentation/promotions/plan-cadeaux-de-commande.md, C10.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Geste de mise en service : l'admin accorde `lfc_order_gifts` à l'écran
-- (`/admin/staff-roles`).
--
-- SEULE dans sa migration : une valeur d'enum ne s'emploie pas dans la
-- transaction qui l'ajoute.
--
-- ⚠️ Retour arrière : la valeur inutilisée reste, sans effet — Postgres n'ôte
-- pas une valeur d'enum. Une fois ACCORDÉE, une API plus ancienne ne sait plus
-- lire le rôle qui la porte : la retirer à l'écran avant de revenir en arrière.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'lfc_order_gifts' AFTER 'lfc_operations';
