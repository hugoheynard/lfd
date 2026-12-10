-- RETOUR ARRIÈRE de 20261210170000_mode_d_activation. MANUEL.
--
-- Retire le mode d'activation. Ne se joue qu'avec le code d'avant ce lot, qui
-- n'écrit pas la colonne. Les activations portées perdent leur forme et se
-- liront comme manuelles ; leur auteur et leur date restent.

ALTER TABLE "public"."companies" DROP CONSTRAINT "companies_activation_mode_known";
ALTER TABLE "public"."companies" DROP COLUMN "activation_mode";

-- Après le retour arrière : la ligne de `_prisma_migrations` reste. La marquer
-- `pnpm --filter lfd-api exec prisma migrate resolve --rolled-back 20261210170000_mode_d_activation`,
-- sinon Prisma croit la colonne présente.
