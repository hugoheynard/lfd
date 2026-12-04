-- LE DROIT DE CONVERTIR LES FACTURES V1 — lot K1 du plan
-- documentation/comptabilite/facturation/plan-conversion-au-back-office.md, § 3.
--
-- `:read` voit l'état, le rapport de l'essai et le journal ; `:write` ouvre
-- la conversion, lance l'essai et convertit.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Geste de mise en service : Hugo se l'accorde à l'écran (`/admin/staff-roles`).
--
-- SEULE dans sa migration : une valeur d'enum ne s'emploie pas dans la
-- transaction qui l'ajoute.
--
-- ⚠️ IRRÉVERSIBLE, et sans conséquence : un retour arrière la laisse en place,
-- inutilisée. Avec le retrait de la conversion, elle devient une ressource
-- retirée (`RETIRED_STAFF_RESOURCES`).

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'invoicing_v1_conversion' AFTER 'events';
