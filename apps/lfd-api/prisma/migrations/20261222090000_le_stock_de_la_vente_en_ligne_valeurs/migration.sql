-- LE STOCK DE LA VENTE EN LIGNE — la suite de numéros des retours clients (lot
-- S9 du plan documentation/folie-shop/plan-stock.md, § 7.3).
--
-- SEULE dans sa migration : une valeur ajoutée à une énumération ne s'emploie
-- pas dans la transaction qui l'ajoute.
--
-- ADDITIVE : aucune ligne existante ne la porte. ⚠️ Retour arrière : une valeur
-- d'énumération ne se retire pas sans recréer le type — on la laisse, morte.

ALTER TYPE "folie_shop"."stock_document_series" ADD VALUE IF NOT EXISTS 'customer_return';
