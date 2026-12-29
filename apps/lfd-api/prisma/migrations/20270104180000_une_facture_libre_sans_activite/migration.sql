-- Une facture libre se saisit sans activité comptable (décidé par Hugo le
-- 2026-12-29). Elle se range alors sous « À ranger » : aucune colonne ne
-- devient nullable, et l'image d'avant relit ces pièces sans rien savoir.
--
-- Sans compte, à dessein : l'export comptable retient ces pièces, il ne leur
-- en devine pas un.
INSERT INTO "public"."accounting_activity" ("id", "name")
VALUES ('unclassified', 'À ranger');
