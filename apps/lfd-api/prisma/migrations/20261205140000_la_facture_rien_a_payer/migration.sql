-- LA FACTURE « RIEN À PAYER » (lot N1)
-- (documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md, § 2.4).
--
-- Une facture du mois dont le total du payeur est nul (une vente ramenée à
-- zéro par une remise) s'émet : elle n'a ni échéance ni moyen de paiement,
-- et elle est « rien à régler » dès l'émission. Le drapeau est une colonne,
-- pas une forme du JSON `payment_means` : un moyen absent se lit aujourd'hui
-- comme un prélèvement.
--
-- Additive : la colonne naît à `false` pour toutes les pièces existantes, qui
-- satisfont donc le CHECK. L'ajout d'une colonne à défaut constant ne réécrit
-- aucune ligne et ne déclenche pas `invoice_immutable` ; celui-ci compare
-- `to_jsonb(NEW)` à `to_jsonb(OLD)` et couvre la colonne neuve sans être
-- réécrit.
--
-- Retour arrière : `prisma/rollback/20261205140000_la_facture_rien_a_payer.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice"
    ADD COLUMN "nothing_due" BOOLEAN NOT NULL DEFAULT false;

-- Rien à payer : une facture (380) à total nul, sans échéance ni moyen.
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_nothing_due_shape" CHECK (
        NOT "nothing_due"
        OR ("total_ttc_cents" = 0 AND "due_on" IS NULL AND "payment_means" IS NULL AND "type" = '380')
    );
