-- LE REMBOURSEMENT DES COMMANDES DE FOLIE EVENT — lot E5.1b
-- documentation/folie-event/plan-e5.md, § 6.1, § 6.2 et § 12.6.
--
-- Une commande passe `refunded` quand `payment` a rendu tout l'encaissé
-- (`order_refund.refunded_cents = paid_cents`). L'API déployée au lot E5.1a
-- sait déjà relire cet état : seule la contrainte l'admet maintenant.
--
-- ⚠️ Additive : la liste des états s'ÉLARGIT, aucune ligne existante ne
-- change. Au retour arrière, une API d'avant E5.1a relirait `refunded` comme
-- une ligne corrompue ; celle d'E5.1a la relit.

ALTER TABLE "folie_event"."purchase"
  DROP CONSTRAINT "purchase_state",
  ADD CONSTRAINT "purchase_state" CHECK ("state" IN ('open', 'paid', 'paid_unfulfilled', 'refunded_by_hand', 'refunded'));
