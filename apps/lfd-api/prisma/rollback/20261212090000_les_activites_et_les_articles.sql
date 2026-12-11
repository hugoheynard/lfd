-- RETOUR ARRIÈRE de 20261212090000_les_activites_et_les_articles. MANUEL.
--
-- Retire les activités, leurs comptes datés, les articles, les pièces libres,
-- les acheteurs ponctuels et les réglages de la facture libre. Ne se joue
-- qu'avec le code d'avant ce lot, et seulement avant toute facture libre :
-- une pièce émise qui cite un acheteur ponctuel (`invoice.payer_company_id`)
-- perdrait l'identité qui la relit, et son activité comptable. Vérifier
-- d'abord que `manual_invoice` et `one_off_buyer` sont vides, et que
-- `invoice.buyer_kind` ne vaut que 'company' ; sinon,
-- décider avec Hugo. Les comptes et articles saisis à l'écran sont PERDUS.

DROP TABLE "public"."manual_invoice_settings";
DROP TABLE "public"."one_off_buyer";
DROP FUNCTION "public"."one_off_buyer_kept"();
DROP TABLE "public"."manual_invoice";
DROP TABLE "public"."manual_invoice_article";
DROP TABLE "public"."accounting_activity_accounts";
DROP FUNCTION "public"."accounting_activity_accounts_immutable"();
DROP TABLE "public"."accounting_activity";

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261212090000_les_activites_et_les_articles';
