-- CE QUE VOIENT LES PARTICULIERS : TOUT LE CATALOGUE, OU UNE OPÉRATION SEULE.
--
-- La clé de l'opération datée montrée et vendue seule aux particuliers, sur le
-- réglage d'ouverture de la boutique. `NULL` = tout le catalogue, l'état de
-- toute ligne existante : rien ne change au déploiement.
--
-- Aucune clé étrangère : une opération ne se supprime pas, elle s'archive, et
-- une clé qui ne désigne plus rien de vendable ferme la vente aux particuliers
-- au lieu de leur rouvrir le catalogue.
--
-- ADDITIF : une colonne nullable, aucune ligne réécrite, aucun droit accordé.
--
-- Retour arrière : fermer d'abord les commandes des particuliers — l'ancien code
-- ignore la colonne et sert tout le catalogue —, puis supprimer la colonne.

SET lock_timeout = '5s';

ALTER TABLE "public"."order_opening_settings"
  ADD COLUMN "b2c_operation_key" TEXT;
