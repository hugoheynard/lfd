-- RETOUR ARRIÈRE de 20261213090000_le_devis_libre. MANUEL.
--
-- Ne se joue qu'avec le code d'avant ce lot. Il PERD les devis libres et leur
-- compteur : vérifier d'abord `SELECT count(*) FROM "public"."manual_quote"`.
-- Les factures émises de devis restent, ce sont des factures libres comme les
-- autres ; seul le lien « facturée depuis le devis … » disparaît.

SET lock_timeout = '5s';

DROP TABLE "public"."manual_quote_counter";

DROP TRIGGER "manual_quote_kept" ON "public"."manual_quote";
DROP FUNCTION "public"."manual_quote_kept"();
DROP TABLE "public"."manual_quote";

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261213090000_le_devis_libre';
