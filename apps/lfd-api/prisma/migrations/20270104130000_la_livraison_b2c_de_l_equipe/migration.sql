-- LA LIVRAISON À UN PARTICULIER, OUVERTE À L'ÉQUIPE À PART DU CLIENT
-- (décidé par Hugo le 2026-12-29).
--
-- `open_to_b2c_staff` : l'équipe peut-elle livrer un particulier ? `NULL` =
-- jamais réglé, l'équipe suit `open_to_b2c`. ADDITIVE : aucune ligne n'est
-- réécrite, et rien ne change tant que personne ne pose le réglage.
--
-- Retour arrière :
--   ALTER TABLE "public"."delivery_settings" DROP COLUMN "open_to_b2c_staff";

SET lock_timeout = '5s';

ALTER TABLE "public"."delivery_settings"
    ADD COLUMN "open_to_b2c_staff" BOOLEAN;
