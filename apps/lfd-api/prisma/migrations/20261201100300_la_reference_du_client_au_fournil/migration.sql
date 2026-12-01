-- LA RÉFÉRENCE DE COMMANDE DU CLIENT, FIGÉE AU FOURNIL
-- (documentation/commandes/passation/plan-numero-de-commande-externe.md, X6,
-- lot N4).
--
-- La feuille d'une commande et l'en-tête du dossier du jour impriment la
-- référence que le client a donnée, à côté de `trade_name … recurring`, figée
-- à l'arrêt comme le reste du bon. Colonne nullable, additive : les lignes
-- déjà en base restent NULL — figées avant la colonne, on ne savait pas — et
-- le binaire d'avant l'ignore.
--
-- Limite assumée (X6) : une référence corrigée après l'arrêt ne réimprime pas
-- la feuille ; elle ne change pas la fabrication. Le BL et la facture, eux,
-- lisent la commande.
--
-- Retour arrière : `prisma/rollback/20261201100300_la_reference_du_client_au_fournil.sql`.
SET lock_timeout = '5s';

ALTER TABLE "production"."production_order"
  ADD COLUMN "external_order_number" TEXT;
