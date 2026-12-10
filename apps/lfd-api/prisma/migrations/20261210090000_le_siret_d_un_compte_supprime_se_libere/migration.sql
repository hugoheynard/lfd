-- Le SIRET d'un compte supprimé (suppression douce, `archived_at` non nul) se
-- libère : il reste sur la fiche, mais ne retient plus un autre compte. Deux
-- comptes NON supprimés ne partagent toujours pas un SIRET. Le nom de l'index
-- est gardé : l'adaptateur reconnaît sa violation au mot « siret ».
-- Réversible : recréer l'index sans la clause `archived_at` (si aucun SIRET
-- n'a été repris entre-temps).
DROP INDEX "public"."companies_siret_unique_when_known";
CREATE UNIQUE INDEX "companies_siret_unique_when_known" ON "public"."companies" ("siret") WHERE "siret" <> '' AND "archived_at" IS NULL;
