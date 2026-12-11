-- LA SORTE D'ACHETEUR DE LA FACTURE (lot L3 de la facture libre,
-- documentation/comptabilite/facturation/plan-facture-libre.md, § 2.3).
--
-- `payer_company_id` porte l'identifiant opaque du payeur : une société de
-- l'annuaire, ou un acheteur ponctuel (`one_off_buyer`). `buyer_kind` dit où
-- le relire.
--
-- ADDITIVE : la colonne naît à 'company', ce que toute pièce émise a été.
-- L'ajout d'une colonne à défaut constant ne réécrit aucune ligne et ne
-- déclenche pas `invoice_immutable` (précédent :
-- `20261210150000_l_application_emettrice`) ; celui-ci compare
-- `to_jsonb(NEW)` à `to_jsonb(OLD)` et couvre la colonne neuve sans être
-- réécrit. Le défaut se retire dans un déploiement suivant, quand tout
-- émetteur la pose.
--
-- Retour arrière : `prisma/rollback/20261212090100_la_sorte_d_acheteur.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice"
    ADD COLUMN "buyer_kind" TEXT NOT NULL DEFAULT 'company';

ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_buyer_kind_known"
    CHECK ("buyer_kind" IN ('company', 'one_off_business', 'one_off_person'));
