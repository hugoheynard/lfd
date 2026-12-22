-- LE TÉLÉPHONE ET LE RÈGLEMENT FIGÉS AU BON — pour le tableau des retraits
-- particuliers (documentation/fournil/dossier-prod-du-jour.md).
--
-- Retour arrière : prisma/rollback/20261227100000_le_telephone_et_le_reglement_du_bon.sql.
--
-- À l'arrêt, le fournil fige deux faits de plus par commande, résolus par le
-- commerce : le téléphone à appeler (contact convenu, sinon l'acheteur
-- particulier, sinon le détenteur du compte ; '' quand aucun) et le règlement
-- tel que le comptoir le lit (`{ kind, label }`, aucun montant).
--
-- ADDITIVE : deux colonnes nullables, aucun remplissage. Une commande figée
-- avant les colonnes garde NULL et se relit « inconnu » — jamais devinée.
-- Le CHECK tient la forme du règlement ; il ne vise aucune ligne existante
-- (toutes NULL), d'où l'ajout validé d'emblée.

SET lock_timeout = '5s';

ALTER TABLE "production"."production_order"
  ADD COLUMN IF NOT EXISTS "sheet_customer_phone" TEXT,
  ADD COLUMN IF NOT EXISTS "sheet_settlement" JSONB
    CONSTRAINT "production_order_sheet_settlement_shape" CHECK (
      "sheet_settlement" IS NULL
      OR (
        jsonb_typeof("sheet_settlement") = 'object'
        AND "sheet_settlement"->>'kind' IN ('to_collect', 'prepaid', 'online', 'account')
        AND jsonb_typeof("sheet_settlement"->'label') = 'string'
      )
    );
