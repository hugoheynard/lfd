-- BARS, MEUBLES ET ZONES D'UN ESPACE (`documentation/folie-event/plan-des-salles.md`, S2)
--
-- ADDITIVE : une colonne sur l'espace et une sur le plan ouvert, vides partout.
--
-- Retour arrière, dans une NOUVELLE migration, le code d'avant revenu :
--   ALTER TABLE "seating"."room" DROP COLUMN "blocks";
--   ALTER TABLE "seating"."plan" DROP COLUMN "blocks";
-- Il perd ce qui est dessiné.

ALTER TABLE "seating"."room" ADD COLUMN "blocks" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "seating"."plan" ADD COLUMN "blocks" JSONB NOT NULL DEFAULT '[]';
