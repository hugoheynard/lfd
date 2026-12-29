-- UN QUATRIÈME LIEU DE RÈGLEMENT : facturée hors de l'application
-- (documentation/evenements/plan-bons-de-commande.md, § 5.1).
--
-- La commande d'un événement que l'organisateur facture avec son propre outil. Le
-- lieu ne dit rien du paiement, à la différence des trois autres.
--
-- Seule dans son dossier : Postgres refuse d'utiliser une valeur d'enum dans la
-- transaction qui l'ajoute. ADDITIVE : aucune ligne réécrite. `orders_shop_till_shape`
-- la couvre déjà (particulier, saisie au comptoir, rien d'attendu chez nous).
--
-- 🔴 Un code qui ne connaît pas cette valeur échoue sur toute requête qui rencontre
-- une commande qui la porte. Rien ne l'écrit dans ce déploiement : le geste qui la
-- crée vient au suivant.
--
-- Retour arrière : `prisma/rollback/20270104150000_le_reglement_facture_hors_de_l_application.sql`.

SET lock_timeout = '5s';

ALTER TYPE "public"."SettlementVenue" ADD VALUE IF NOT EXISTS 'billed_outside';
