-- RETOUR ARRIÈRE de 20261212180000_l_envoi_de_la_facture_libre. MANUEL.
--
-- Ne se joue qu'avec le code d'avant ce lot. Il perd les adresses saisies des
-- acheteurs ponctuels et le choix d'envoi des sociétés. La clôture redevient
-- obligatoire sur une retenue : vérifier d'abord
-- `SELECT count(*) FROM "public"."invoice_notice_hold" WHERE "period_closes_at" IS NULL` = 0
-- (une facture libre retenue l'empêche ; l'envoyer, ou retirer sa retenue à la main).

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice_notice_hold" ALTER COLUMN "period_closes_at" SET NOT NULL;

ALTER TABLE "public"."manual_invoice_settings"
    DROP CONSTRAINT "manual_invoice_settings_notice_sending_known";
ALTER TABLE "public"."manual_invoice_settings" DROP COLUMN "notice_sending";

ALTER TABLE "public"."one_off_buyer" DROP COLUMN "email";

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261212180000_l_envoi_de_la_facture_libre';
