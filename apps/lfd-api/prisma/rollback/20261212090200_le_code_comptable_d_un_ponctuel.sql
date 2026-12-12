-- RETOUR ARRIÈRE de 20261212090200_le_code_comptable_d_un_ponctuel. MANUEL.
--
-- Échoue tant qu'un code sans SIREN existe (le NOT NULL ne se repose pas) :
-- un code figé ne s'efface pas, le déclencheur le refuse. Ne se joue
-- qu'avant tout code d'acheteur ponctuel, avec le code d'avant ce lot.
-- Vérifier d'abord
-- `SELECT count(*) FROM "public"."payer_ledger_account" WHERE "payer_kind" <> 'company'` = 0 :
-- un code de ponctuel AVEC un SIREN passerait le NOT NULL, et se lirait ensuite
-- comme celui d'une société.

SET lock_timeout = '5s';

BEGIN;
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "public"."payer_ledger_account" WHERE "payer_kind" <> 'company') THEN
        RAISE EXCEPTION 'retour arrière refusé : un code comptable d''acheteur ponctuel existe';
    END IF;
END;
$$;
ALTER TABLE "public"."payer_ledger_account" DROP CONSTRAINT "payer_ledger_account_company_siren";
ALTER TABLE "public"."payer_ledger_account" ALTER COLUMN "siren" SET NOT NULL;
ALTER TABLE "public"."payer_ledger_account" DROP CONSTRAINT "payer_ledger_account_payer_kind_known";
ALTER TABLE "public"."payer_ledger_account" DROP COLUMN "payer_kind";
COMMIT;

-- Puis retirer sa ligne de `_prisma_migrations` :
--   DELETE FROM "_prisma_migrations"
--    WHERE "migration_name" = '20261212090200_le_code_comptable_d_un_ponctuel';
