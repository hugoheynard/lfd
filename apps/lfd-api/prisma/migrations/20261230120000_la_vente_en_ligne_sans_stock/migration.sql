-- La commande en ligne d'un particulier pour aujourd'hui, sans vérifier le
-- stock reçu, réglée point par point (décidé par Hugo le 2026-12-26 ;
-- limites-de-commande/jour-meme-sur-stock.md § 5).
--
-- ADDITIVE : une colonne à défaut `false`, la vérification d'aujourd'hui.
-- Aucun droit n'est accordé.

SET lock_timeout = '5s';

ALTER TABLE "public"."counter_stock_settings"
  ADD COLUMN "public_online_without_stock" BOOLEAN NOT NULL DEFAULT false;
