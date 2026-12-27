-- RETOUR ARRIÈRE de 20261230181000_le_choix_d_une_facture_a_part
-- (documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md, § 4.5).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- La table est additive : le code d'avant l'ignore. La jouer efface le réglage
-- de chaque payeur ; le journal garde qui l'avait posé
-- (`company.separate_invoice_choice_set`). Les commandes déjà à part le restent :
-- leur marque vit sur `orders`.
SET lock_timeout = '5s';

DROP TABLE "public"."company_separate_invoice_choice";
