-- RETOUR ARRIÈRE de 20261211210000_l_application_emettrice_sans_defaut. MANUEL.
--
-- Remet le défaut ; aucune ligne n'est touchée.

ALTER TABLE "public"."invoice" ALTER COLUMN "issuing_application" SET DEFAULT 'lafoliecoffee';

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261211210000_l_application_emettrice_sans_defaut';
