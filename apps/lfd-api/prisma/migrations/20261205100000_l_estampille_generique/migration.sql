-- L'ESTAMPILLE GÉNÉRIQUE — plan
-- `documentation/caching-usage/plan-l-estampille-generique.md`, § 3 (lot P1).
--
-- Additive : une table neuve, deux fonctions. Aucun sujet réel n'est attaché
-- ici (le premier, la société, viendra avec son lot) : aucune table existante
-- ne reçoit de déclencheur.
--
-- Retour arrière : `DROP FUNCTION "public"."attach_cache_stamp"(text, text,
-- text, text[])`, `DROP FUNCTION "public"."bump_cache_stamp"()` (après avoir
-- retiré les déclencheurs `*_cache_stamp_*` qu'une migration suivante aurait
-- posés), `DROP TABLE "public"."cache_stamps"`.
--
-- 🔴 Un COMPTEUR, jamais un journal : il ne redescend pas, ne se purge pas,
-- ne revient donc jamais à une valeur déjà vue (règle 1).
--
-- 🔴 `BEFORE … FOR EACH STATEMENT` : le verrou de la ligne d'estampille est
-- pris avant ceux des lignes écrites, et l'ordre des validations suit l'ordre
-- des numéros (règle 2). Une instruction qui ne touche aucune ligne fait
-- monter le numéro aussi : plus large que nécessaire, jamais trop étroit.

CREATE TABLE "public"."cache_stamps" (
    "subject" TEXT   NOT NULL,
    "scope"   TEXT   NOT NULL DEFAULT '',
    "value"   BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "cache_stamps_pkey" PRIMARY KEY ("subject", "scope")
);

-- Le sujet est l'argument du déclencheur. Une ligne absente est CRÉÉE à 1
-- plutôt qu'ignorée : un `UPDATE` sur zéro ligne laisserait passer l'écriture
-- sans faire monter le numéro. La nouvelle valeur part en `NOTIFY`, que
-- Postgres ne délivre qu'à la validation.
CREATE OR REPLACE FUNCTION "public"."bump_cache_stamp"() RETURNS trigger AS $$
DECLARE
  v_subject text := TG_ARGV[0];
  v_value   bigint;
BEGIN
  INSERT INTO "public"."cache_stamps" ("subject", "scope", "value")
  VALUES (v_subject, '', 1)
  ON CONFLICT ("subject", "scope") DO UPDATE SET "value" = "cache_stamps"."value" + 1
  RETURNING "value" INTO v_value;
  PERFORM pg_notify('cache_stamps', v_subject || ':' || v_value);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Mettre une table sous un sujet, en une ligne de migration. Trois
-- déclencheurs aux noms prévisibles ; `UPDATE OF` quand des colonnes sont
-- nommées (une colonne que le cache ne garde pas ne vide rien).
--
-- 🔴 Un sujet par table : une table qui porte déjà un déclencheur
-- `_cache_stamp_` est refusée. Aucune instruction ne verrouille ainsi deux
-- estampilles par une même table, ce qui écarte un ordre de verrous croisé.
CREATE OR REPLACE FUNCTION "public"."attach_cache_stamp"(
  p_subject text,
  p_schema  text,
  p_table   text,
  p_columns text[] DEFAULT NULL
) RETURNS void AS $$
DECLARE
  v_target  text := quote_ident(p_schema) || '.' || quote_ident(p_table);
  v_subject text := quote_literal(p_subject);
  v_update  text := 'UPDATE';
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = p_schema
      AND c.relname = p_table
      AND NOT t.tgisinternal
      AND t.tgname LIKE '%\_cache\_stamp\_%'
  ) THEN
    RAISE EXCEPTION 'La table %.% est déjà sous un sujet de cache : un seul sujet par table.', p_schema, p_table;
  END IF;

  IF p_columns IS NOT NULL THEN
    SELECT 'UPDATE OF ' || string_agg(quote_ident(col), ', ')
    INTO v_update
    FROM unnest(p_columns) AS col;
  END IF;

  EXECUTE format(
    'CREATE TRIGGER %I BEFORE INSERT OR DELETE ON %s FOR EACH STATEMENT EXECUTE FUNCTION "public"."bump_cache_stamp"(%s)',
    p_table || '_cache_stamp_write', v_target, v_subject);
  EXECUTE format(
    'CREATE TRIGGER %I BEFORE %s ON %s FOR EACH STATEMENT EXECUTE FUNCTION "public"."bump_cache_stamp"(%s)',
    p_table || '_cache_stamp_update', v_update, v_target, v_subject);
  EXECUTE format(
    'CREATE TRIGGER %I BEFORE TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION "public"."bump_cache_stamp"(%s)',
    p_table || '_cache_stamp_truncate', v_target, v_subject);

  INSERT INTO "public"."cache_stamps" ("subject", "scope", "value")
  VALUES (p_subject, '', 0)
  ON CONFLICT ("subject", "scope") DO NOTHING;
END;
$$ LANGUAGE plpgsql;
