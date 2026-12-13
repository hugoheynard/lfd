-- LE SOCLE DE LA FOLIE SHOP — lot C1 du plan
-- documentation/folie-shop/plan-catalogue.md, § 2–3 et § 8.
--
-- Le schéma du bloc `src/folie-shop/`, vide : ses tables arrivent avec leurs
-- agrégats, chacune par sa migration. Aucune clé étrangère n'y entrera ni n'en
-- sortira : le bloc doit pouvoir partir dans sa propre application.
--
-- La ressource de droit du catalogue textile. 🔴 AUCUN droit accordé ici
-- (`lint:no-role-grants-in-migrations`) : rien n'est écrit dans
-- `staff_role_definitions` ni `staff_permission_overrides`. Geste de mise en
-- service : l'admin accorde `folie_shop_catalogue` à l'écran
-- (`/admin/staff-roles`).
--
-- La valeur d'enum n'est employée par rien dans cette migration : Postgres
-- refuse seulement de s'en servir dans la transaction qui l'ajoute.
--
-- ⚠️ Additive et sans conséquence au retour arrière : le schéma vide et la
-- valeur inutilisée restent en place.

CREATE SCHEMA IF NOT EXISTS "folie_shop";

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_shop_catalogue';
