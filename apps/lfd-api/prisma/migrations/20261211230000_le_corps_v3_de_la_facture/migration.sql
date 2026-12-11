-- LE CORPS V3 DE LA FACTURE (lot L1 de la facture libre,
-- documentation/comptabilite/facturation/plan-facture-libre.md, § 2.9).
--
-- Une pièce peut porter le corps v3 : groupes, remise de ligne en montant
-- (BG-27), motifs des remises et frais de document. Les pièces v2 ne changent
-- pas ; le CHECK s'élargit, il ne se resserre pas. ADDITIVE.
--
-- Retour arrière : `prisma/rollback/20261211230000_le_corps_v3_de_la_facture.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_body_version_v2";
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_body_version_known" CHECK ("body_version" IN (2, 3));
