-- RETOUR ARRIÈRE de 20261202120000_les_fenetres_de_livraison_par_zone.
--
-- Efface la grille de fenêtres de chaque zone et la source choisie : les
-- zones générées redeviennent toutes « du commercial », et leurs règles sont
-- perdues (à ressaisir). Les fenêtres des adresses ne sont pas touchées.
-- Le geste se décide avec Hugo.

DROP TABLE "public"."delivery_zone_window_rules";
ALTER TABLE "public"."delivery_zones" DROP COLUMN "window_source";
DROP TYPE "public"."delivery_window_source";
