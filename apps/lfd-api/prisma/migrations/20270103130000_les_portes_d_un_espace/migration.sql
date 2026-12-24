-- LES PORTES D'UN ESPACE (`documentation/folie-event/plan-des-salles.md`, lot S2)
--
-- ADDITIVE : une colonne sur l'espace et une sur le plan ouvert, vides partout. Un plan
-- déjà ouvert reste sans porte : il est la copie de l'espace tel qu'il était.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   ALTER TABLE "seating"."room" DROP COLUMN "doors";
--   ALTER TABLE "seating"."plan" DROP COLUMN "doors";
-- Il perd les portes dessinées.

ALTER TABLE "seating"."room" ADD COLUMN "doors" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "seating"."plan" ADD COLUMN "doors" JSONB NOT NULL DEFAULT '[]';
