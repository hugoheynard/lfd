-- « À ranger » et « Hors circuits » n'ont jamais de compte de vente : leur en
-- donner un ferait partir dans l'export des pièces qui doivent rester dehors,
-- et un fichier parti ne se reprend pas. Tenu en base, donc aussi pour une image
-- d'avant, qui ne connaît pas ces deux activités.
ALTER TABLE "public"."accounting_activity_accounts"
    ADD CONSTRAINT "accounting_activity_accounts_ledger_only"
        CHECK ("activity_id" NOT IN ('unclassified', 'outside-ledger'));
