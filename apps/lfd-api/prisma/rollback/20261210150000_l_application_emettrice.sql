-- RETOUR ARRIÈRE de 20261210150000_l_application_emettrice. MANUEL.
--
-- Retire l'application émettrice. Ne se joue qu'avec le code d'avant ce lot,
-- qui n'écrit pas la colonne. Les pièces émises depuis perdent ce qu'elles
-- disaient de leur application : tant qu'une seule application émet, la
-- valeur est 'lafoliecoffee' partout et rien ne se perd — à vérifier par
-- `SELECT DISTINCT "issuing_application" FROM "public"."invoice"`.

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_issuing_application_known";
ALTER TABLE "public"."invoice" DROP COLUMN "issuing_application";

-- Après le retour arrière : la ligne de `_prisma_migrations` reste. La marquer
-- `pnpm --filter lfd-api exec prisma migrate resolve --rolled-back 20261210150000_l_application_emettrice`,
-- sinon Prisma croit la colonne présente.
