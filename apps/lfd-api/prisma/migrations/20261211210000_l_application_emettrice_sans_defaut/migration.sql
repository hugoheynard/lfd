-- L'APPLICATION ÉMETTRICE SANS DÉFAUT (lot A2b)
-- (documentation/comptabilite/facturation/le-bloc-invoicing.md, l'application émettrice).
--
-- Le code pose l'application sur toute pièce depuis 20261210150000, en
-- production depuis le 2026-12-10 : le défaut 'lafoliecoffee' ne servait plus
-- qu'à classer en silence une émission qui l'oublierait. Sans lui, elle échoue
-- en base. Les lignes existantes gardent leur valeur ; aucune n'est réécrite,
-- `invoice_immutable` n'est pas sollicité.
--
-- Retour arrière : `prisma/rollback/20261211210000_l_application_emettrice_sans_defaut.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice" ALTER COLUMN "issuing_application" DROP DEFAULT;
