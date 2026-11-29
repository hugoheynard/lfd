-- LE DROIT DE VALIDER LES RATTRAPAGES D'ARGENT — lot V2 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- §§ 26 et 29 (« V2 — la surcouche de validation »).
--
-- `:write` valide ou refuse les propositions des autres ; `:read` n'ouvre
-- rien (la liste se lit avec `b2b_accounting_adjustments:read`).
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Geste de mise en service : l'admin accorde
-- `b2b_accounting_adjustments_approval` à l'écran (`/admin/staff-roles`).
--
-- SEULE dans sa migration : une valeur d'enum ne s'emploie pas dans la
-- transaction qui l'ajoute.
--
-- ⚠️ IRRÉVERSIBLE, et sans conséquence : un retour arrière la laisse en place,
-- inutilisée.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'b2b_accounting_adjustments_approval' AFTER 'b2b_accounting_adjustments';
