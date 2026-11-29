-- LE DROIT DES RATTRAPAGES DE LA COMPTABILITÉ — lot P3 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 19
-- (« Le droit et la cloche ») et § 21 (le nom).
--
-- `:write` fait les gestes de rattrapage ; `:read` voit la page et reçoit la
-- cloche.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Geste de mise en service : l'admin accorde `b2b_accounting_adjustments` à
-- l'écran (`/admin/staff-roles`).
--
-- SEULE dans sa migration : une valeur d'enum ne s'emploie pas dans la
-- transaction qui l'ajoute.
--
-- ⚠️ IRRÉVERSIBLE, et sans conséquence : un retour arrière la laisse en place,
-- inutilisée.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'b2b_accounting_adjustments' AFTER 'b2b_accounting';
