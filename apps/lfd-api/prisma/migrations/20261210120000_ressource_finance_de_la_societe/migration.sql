-- LE DROIT DE LA FINANCE DE LA SOCIÉTÉ — lot L5, étape « étendre », du plan
-- documentation/comptabilite/plan-espace-lfd-et-espace-lfc.md, § 2.10.
--
-- `company_finance` ouvre l'espace Finance du back-office. Les contrôleurs
-- que seul cet espace lit l'acceptent À CÔTÉ de leur droit actuel ; le
-- resserrement viendra dans un déploiement ultérieur.
--
-- 🔴 AUCUN droit accordé ici (`lint:no-role-grants-in-migrations`) : rien
-- n'est écrit dans `staff_role_definitions` ni `staff_permission_overrides`.
-- Geste de mise en service : Hugo l'accorde à l'écran (`/admin/staff-roles`).
--
-- SEULE dans sa migration : une valeur d'enum ne s'emploie pas dans la
-- transaction qui l'ajoute.
--
-- ⚠️ IRRÉVERSIBLE, et sans conséquence : un retour arrière la laisse en place,
-- inutilisée.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'company_finance' AFTER 'b2b_accounting';
