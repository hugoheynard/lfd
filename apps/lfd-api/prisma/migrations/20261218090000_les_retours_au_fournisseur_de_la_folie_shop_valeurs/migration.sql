-- LES RETOURS AU FOURNISSEUR ET LES CONTRE-PASSATIONS DE LA FOLIE SHOP — les
-- valeurs d'énumération (lot S7 du plan documentation/folie-shop/plan-stock.md,
-- § 4.5, § 4.7, § 4.8).
--
-- SEULES dans leur migration : une valeur ajoutée à une énumération ne
-- s'emploie pas dans la transaction qui l'ajoute, et la migration suivante
-- nomme `reversed` dans une contrainte.
--
-- ADDITIVE : aucune ligne existante ne les porte. ⚠️ Retour arrière : une
-- valeur d'énumération ne se retire pas sans recréer le type — on les laisse,
-- mortes. Une facture déjà contre-passée serait illisible à l'ancien code.

ALTER TYPE "folie_shop"."supplier_invoice_status" ADD VALUE IF NOT EXISTS 'reversed';

ALTER TYPE "folie_shop"."stock_document_series" ADD VALUE IF NOT EXISTS 'supplier_return';
