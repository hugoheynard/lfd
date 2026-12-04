-- RETOUR de 20261203110000_la_societe_dans_son_schema, écrit comme une
-- MIGRATION EN AVANT (plan legal-entities, § 8 ter bis) : il s'ajoute sous
-- `prisma/migrations/` avec un horodatage neuf, jamais par
-- `migrate resolve --rolled-back` (qui ne vaut que pour une migration en
-- échec).
--
-- 🔴 À FAIRE PARTIR DANS LE MÊME DÉPLOIEMENT, sans quoi l'image vise une
-- table qui n'est plus là :
--   · `prisma/schema/datasource.prisma` : retirer "legal_entities" de
--     `schemas` ;
--   · le modèle `LegalEntity` revient de `prisma/schema/legal_entities/` dans
--     `prisma/schema/public/accounting.prisma`, avec `@@schema("public")` ;
--   · le SQL écrit à la main revient au nom `"public"."legal_entities"`
--     (`legal-entities/creditor/infrastructure/prisma-creditor-freeze.ts`) ;
--   · `schema-drift-admitted.json` : les deux écarts reprennent le nom sans
--     schéma ; `test/dev-scenario-scene.ts` (`MEASURED_SCHEMAS`) perd le
--     schéma.
-- Si la vue de transition a déjà été retirée, ce retour la remplace : le
-- `DROP VIEW IF EXISTS` n'échoue pas. Aucune donnée n'est perdue : `SET SCHEMA`
-- déplace, il ne recopie pas.

SET lock_timeout = '5s';

DROP VIEW IF EXISTS "public"."legal_entities";

ALTER TABLE "legal_entities"."legal_entities" SET SCHEMA "public";

DROP SCHEMA IF EXISTS "legal_entities";

DO $$
BEGIN
    IF to_regclass('"public"."legal_entities"') IS NULL THEN
        RAISE EXCEPTION 'retour de la_societe_dans_son_schema: public.legal_entities manque — rien n''est appliqué';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
         WHERE tgrelid = '"public"."legal_entities"'::regclass
           AND tgname = 'legal_entity_never_deleted'
           AND NOT tgisinternal
    ) THEN
        RAISE EXCEPTION 'retour de la_societe_dans_son_schema: le déclencheur legal_entity_never_deleted n''a pas suivi la table — rien n''est appliqué';
    END IF;
END;
$$;
