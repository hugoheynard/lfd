-- Retour arrière de `20270104200000_deux_activites_sans_compte`.
ALTER TABLE "public"."accounting_activity_accounts"
    DROP CONSTRAINT "accounting_activity_accounts_ledger_only";
