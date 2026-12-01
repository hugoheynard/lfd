-- LA RÉFÉRENCE DE COMMANDE DU CLIENT ET LE HT DE CHAQUE BON, FIGÉS SUR LA FACTURE
-- (documentation/commandes/passation/plan-numero-de-commande-externe.md, X8,
-- X9, X13, X17, lot N5).
--
-- Une facture se rend depuis ses propres tables, jamais depuis `orders` : la
-- référence que le client a donnée à chaque bon et le HT de ce bon se figent
-- sur sa ligne `invoice_order`, posés à l'INSERT. La page de correspondance
-- des bons les imprime ; la somme des HT d'une facture vaut sa base
-- imposable, et l'agrégat refuse une pièce où elle ne tombe pas juste.
--
-- ADDITIVE : deux colonnes nullables, NULL pour toute pièce déjà émise (X11 :
-- rien n'est rattrapé), qui garde son rendu. Le déclencheur
-- `invoice_order_immutable` refuse déjà tout UPDATE d'une ligne : il tient
-- les deux colonnes sans changement, comme la livraison offerte.
--
-- - `external_order_number` : la forme de `orders_external_order_number_shape`
--   (texte rogné, de 1 à 50 caractères) ;
-- - `pretax_cents` : NULL sur un avoir, dont le montant ne se découpe pas par
--   bon (X17) — un HT hérité de la facture serait faux sur un avoir partiel.
--
-- 🔴 Irréversible à la première facture émise avec ces colonnes : le PDF se
-- rend après l'émission, hors transaction, en relisant `invoice_order`.
-- Retour arrière : `prisma/rollback/20261201100400_la_reference_du_client_sur_la_facture.sql`.
SET lock_timeout = '5s';

ALTER TABLE "public"."invoice_order"
  ADD COLUMN "external_order_number" TEXT,
  ADD COLUMN "pretax_cents" INTEGER,
  ADD CONSTRAINT "invoice_order_external_order_number_shape" CHECK (
    "external_order_number" IS NULL
    OR (
      char_length("external_order_number") BETWEEN 1 AND 50
      AND "external_order_number" = btrim("external_order_number")
    )
  ),
  ADD CONSTRAINT "invoice_order_credit_note_without_pretax" CHECK (
    "invoice_type" = '380' OR "pretax_cents" IS NULL
  );
