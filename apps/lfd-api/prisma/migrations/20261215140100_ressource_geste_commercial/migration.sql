-- LE DROIT DE FAIRE UN GESTE COMMERCIAL — plan
-- documentation/comptabilite/facturation/plan-geste-commercial.md, § 6.
--
-- Une revue du bon remis qui porte un geste commercial demande ce droit en
-- plus du sien (`b2b_accounting_adjustments`), et suit la validation à
-- quatre yeux comme les autres rattrapages d'argent.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Geste de mise en service : l'admin l'accorde à l'écran
-- (`/admin/staff-roles`).
--
-- SEULE dans sa migration : une valeur d'enum ne s'emploie pas dans la
-- transaction qui l'ajoute.
--
-- ⚠️ IRRÉVERSIBLE, et sans conséquence : un retour arrière la laisse en place,
-- inutilisée.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'b2b_accounting_adjustments_gesture' AFTER 'b2b_accounting_adjustments_self_approval';
