-- LA RÉFÉRENCE DE COMMANDE DONNÉE PAR LE CLIENT, SUR LA COMMANDE
-- (documentation/commandes/passation/plan-numero-de-commande-externe.md,
-- X3, lot N2).
--
-- ADDITIVE : une colonne nullable, `NULL` pour toute commande existante (X11 :
-- rien n'est rattrapé), et un CHECK qui ne juge que les valeurs posées. Les
-- binaires en place ne la lisent ni ne l'écrivent.
--
-- La forme est celle du value object `ExternalOrderNumber` : texte rogné, de
-- 1 à 50 caractères. Aucune unicité : un même bon du client peut couvrir
-- plusieurs livraisons. La colonne n'entre dans aucune clé de facture.
--
-- Retour arrière : `prisma/rollback/20261201100100_le_numero_de_commande_externe_de_la_commande.sql`.
SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
    ADD COLUMN "external_order_number" TEXT,
  ADD CONSTRAINT "orders_external_order_number_shape" CHECK (
    "external_order_number" IS NULL
    OR (
      char_length("external_order_number") BETWEEN 1 AND 50
      AND "external_order_number" = btrim("external_order_number")
    )
  );
