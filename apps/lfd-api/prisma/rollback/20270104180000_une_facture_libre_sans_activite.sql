-- Retour arrière de `20270104180000_une_facture_libre_sans_activite`. Refusé par
-- les clés étrangères dès qu'une facture, un devis ou un article est « À ranger » :
-- la ligne reste alors en place, l'image d'avant la lit comme une activité.
DELETE FROM "public"."accounting_activity" WHERE "id" = 'unclassified';
