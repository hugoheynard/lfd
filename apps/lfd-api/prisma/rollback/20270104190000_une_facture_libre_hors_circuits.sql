-- Retour arrière de `20270104190000_une_facture_libre_hors_circuits`. Refusé par les
-- clés étrangères dès qu'une facture ou un devis est « Hors circuits » : la ligne
-- reste alors en place.
--
-- ⚠️ L'image d'avant ne sait pas écarter ces pièces : elle les retient faute de
-- compte, et si leur client n'a pas de code comptable, elle arrête TOUT l'export
-- de la société. Lui donner un code débloque ; aucune de ces pièces ne part.
DELETE FROM "public"."accounting_activity" WHERE "id" = 'outside-ledger';
