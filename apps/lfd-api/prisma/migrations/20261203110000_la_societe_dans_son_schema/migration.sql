-- La société dans son schéma (plan legal-entities, E6 ; § 8 ter et § 8 ter bis).
--
-- `legal_entities` quitte `public` pour le schéma de son bloc. ÉCRITE À LA
-- MAIN : `prisma migrate diff` traduit un `@@schema` changé en DROP TABLE +
-- CREATE TABLE, une destruction. `SET SCHEMA` déplace la table avec ses
-- données, index, CHECK et déclencheurs : rien n'est recopié.
--
-- Plus aucune clé étrangère ne la vise (E5), et aucune fonction ne la cite
-- par son nom : `pg_proc.prosrc ~* 'legal_entities'` ne rend rien (vérifié en
-- base locale le 2026-12-03). Le déclencheur `legal_entity_never_deleted`
-- suit la table ; sa fonction reste dans `public` et ne lit que `OLD."id"`.
--
-- La VUE de transition `public.legal_entities` : `migrate deploy` passe avant
-- la bascule du code, et l'image en ligne interroge `public.legal_entities`
-- une à deux minutes. Vue simple sur une seule table, donc modifiable : le SQL
-- de l'image de `dev` (INSERT … RETURNING, UPDATE à verrou optimiste,
-- `FOR SHARE` / `FOR NO KEY UPDATE` / `FOR UPDATE`, jointure, ON CONFLICT) y a
-- été rejoué sans échec le 2026-12-03, et un DELETE y est refusé par le
-- déclencheur de la table. Elle est retirée par une migration du déploiement
-- suivant.
--
-- Retour arrière : prisma/rollback/20261203110000_la_societe_dans_son_schema.sql.

-- Borne l'attente du verrou : une transaction longue fait échouer la migration
-- au lieu de mettre le trafic en file derrière elle.
SET lock_timeout = '5s';

CREATE SCHEMA IF NOT EXISTS "legal_entities";

ALTER TABLE "public"."legal_entities" SET SCHEMA "legal_entities";

-- Retirée par une migration du déploiement suivant (plan legal-entities, E6).
CREATE VIEW "public"."legal_entities" AS SELECT * FROM "legal_entities"."legal_entities";

-- La garde : la table a changé de schéma, l'interdit de suppression l'a suivie,
-- et seule la vue de transition reste dans `public`.
DO $$
BEGIN
    IF to_regclass('"legal_entities"."legal_entities"') IS NULL THEN
        RAISE EXCEPTION 'la_societe_dans_son_schema: la table legal_entities.legal_entities manque — rien n''est appliqué';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = 'legal_entities' AND c.relkind = 'v'
    ) THEN
        RAISE EXCEPTION 'la_societe_dans_son_schema: la vue de transition public.legal_entities manque — rien n''est appliqué';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
         WHERE tgrelid = '"legal_entities"."legal_entities"'::regclass
           AND tgname = 'legal_entity_never_deleted'
           AND NOT tgisinternal
    ) THEN
        RAISE EXCEPTION 'la_societe_dans_son_schema: le déclencheur legal_entity_never_deleted n''a pas suivi la table — rien n''est appliqué';
    END IF;
    IF EXISTS (
        SELECT 1 FROM pg_proc
         WHERE regexp_replace(prosrc, '"?legal_entities"?\."?legal_entities"?', '', 'gi') ~* 'legal_entities'
    ) THEN
        RAISE EXCEPTION 'la_societe_dans_son_schema: une fonction cite encore legal_entities sans son schéma — rien n''est appliqué';
    END IF;
END;
$$;
