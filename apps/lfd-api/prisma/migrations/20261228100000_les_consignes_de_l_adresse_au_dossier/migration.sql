-- LES CONSIGNES DE L'ADRESSE ET LE RÉGLAGE DE LA PROCÉDURE AU DOSSIER DU JOUR
-- (documentation/fournil/dossier-prod-du-jour.md ; décidé par Hugo le
-- 2026-12-20 : la note de l'adresse toujours imprimée, la procédure de
-- livraison selon un réglage du dossier).
--
-- Retour arrière : prisma/rollback/20261228100000_les_consignes_de_l_adresse_au_dossier.sql.
--
-- À l'arrêt, le fournil fige deux faits de plus par commande, lus par le
-- commerce sur la commande (où ils sont figés depuis la passation) : la note
-- de l'adresse ('' quand aucune) et la procédure de livraison, une liste
-- ordonnée `[{ title, body }]`. Le réglage « imprimer la procédure » rejoint
-- le contenu du dossier, éteint par défaut. Aucun droit accordé ici : la page
-- s'écrit sous `production_settings`.
--
-- ADDITIVE : deux colonnes nullables sans remplissage — une commande figée
-- avant elles garde NULL et se relit « sans consignes », jamais devinée — et
-- une colonne de réglage avec son défaut, les lignes existantes ne changent
-- pas de sens. Le CHECK de la procédure ne vise aucune ligne existante
-- (toutes NULL), d'où l'ajout validé d'emblée.

SET lock_timeout = '5s';

ALTER TABLE "production"."production_order"
  ADD COLUMN IF NOT EXISTS "sheet_address_note" TEXT,
  ADD COLUMN IF NOT EXISTS "sheet_delivery_procedure" JSONB
    CONSTRAINT "production_order_sheet_delivery_procedure_shape" CHECK (
      "sheet_delivery_procedure" IS NULL
      OR jsonb_typeof("sheet_delivery_procedure") = 'array'
    );

ALTER TABLE "production"."production_display_settings"
    ADD COLUMN IF NOT EXISTS "dossier_delivery_procedure" BOOLEAN NOT NULL DEFAULT false;
