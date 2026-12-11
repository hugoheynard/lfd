-- LE CODE COMPTABLE D'UN ACHETEUR PONCTUEL (lot L3 de la facture libre,
-- documentation/comptabilite/facturation/plan-facture-libre.md, § 2.10).
--
-- Un acheteur ponctuel qui prend un code à lui n'a pas toujours de SIREN (un
-- particulier). La table ne sait pas qui est une société : `payer_kind` le
-- dit, et le CHECK exige toujours le SIREN d'une société.
--
-- ADDITIVE : une colonne à défaut constant ('company', ce que tout code
-- inscrit a été) et une contrainte NOT NULL desserrée. Aucune ligne n'est
-- réécrite : l'ajout de colonne et le changement de contrainte sont du DDL,
-- `payer_ledger_account_immutable` (par ligne, sur UPDATE) ne se déclenche pas.
-- Le CHECK neuf se vérifie sur les lignes présentes, qui ont toutes un SIREN.
--
-- Retour arrière : `prisma/rollback/20261212090200_le_code_comptable_d_un_ponctuel.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."payer_ledger_account"
    ADD COLUMN "payer_kind" TEXT NOT NULL DEFAULT 'company';

ALTER TABLE "public"."payer_ledger_account"
    ADD CONSTRAINT "payer_ledger_account_payer_kind_known"
    CHECK ("payer_kind" IN ('company', 'one_off'));

ALTER TABLE "public"."payer_ledger_account" ALTER COLUMN "siren" DROP NOT NULL;

ALTER TABLE "public"."payer_ledger_account"
    ADD CONSTRAINT "payer_ledger_account_company_siren"
    CHECK ("payer_kind" <> 'company' OR "siren" IS NOT NULL);
