-- Le payeur au compte peut régler par CARTE, PAR LIEN
-- (`documentation/comptabilite/facturation/plan-facture-payee-par-lien.md`,
-- I2, § 5.1). Additif : le CHECK est élargi, jamais resserré ; aucune ligne
-- existante ne change. Retour arrière : `prisma/rollback/` (même nom).

ALTER TABLE "public"."payer_collection_means"
    DROP CONSTRAINT "payer_collection_means_means";

ALTER TABLE "public"."payer_collection_means"
    ADD CONSTRAINT "payer_collection_means_means"
        CHECK ("means" IN ('sepa_debit', 'bank_transfer', 'card_link'));
