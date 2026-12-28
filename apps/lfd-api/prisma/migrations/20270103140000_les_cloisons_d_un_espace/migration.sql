-- LES CLOISONS D'UN ESPACE (`documentation/folie-event/plan-des-salles.md`, lot S2)
--
-- ADDITIVE : une colonne sur l'espace et une sur le plan ouvert, vides partout. Une porte
-- déjà dessinée est dans un mur ; elle se lit sans rien changer.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   ALTER TABLE "seating"."room" DROP COLUMN "partitions";
--   ALTER TABLE "seating"."plan" DROP COLUMN "partitions";
-- Il perd les cloisons ; les portes posées dessus sont à retirer AVANT de `doors`, sans
-- quoi le code d'avant refuse de relire l'espace.

ALTER TABLE "seating"."room" ADD COLUMN "partitions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "seating"."plan" ADD COLUMN "partitions" JSONB NOT NULL DEFAULT '[]';
