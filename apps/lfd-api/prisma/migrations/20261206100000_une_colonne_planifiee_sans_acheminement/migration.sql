-- UNE COLONNE PLANIFIÉE SANS ACHEMINEMENT (décidé par Hugo le 2026-12-06)
-- (documentation/commandes/planificateur/plan-planificateur-de-commandes.md, § 3.2).
--
-- Une colonne peut s'enregistrer en brouillon AVANT que le client ait choisi
-- son mode et son heure : `routing` et `window_end` deviennent nullables,
-- ensemble (`window_start` aussi nul dans ce cas). Au gel du jour, une colonne
-- encore sans acheminement est manquée AVEC sa trace (`refusal_cause =
-- 'no_routing'` et sa phrase) : le CHECK des issues l'admet désormais.
--
-- L'unicité (société, jour, créneau) ne vise plus que les colonnes qui ont un
-- créneau : l'index d'origine est en `NULLS NOT DISTINCT`, deux brouillons
-- sans créneau du même jour s'y heurteraient. Le nouvel index est posé AVANT
-- la chute de l'ancien : l'unicité n'est jamais absente.
--
-- ADDITIVE : rien n'est resserré, aucune ligne existante ne change ; les
-- binaires en place écrivent toujours un acheminement. Retour arrière :
-- `prisma/rollback/20261206100000_une_colonne_planifiee_sans_acheminement.sql`
-- (les colonnes sans acheminement doivent d'abord être manquées ou retirées).
SET lock_timeout = '5s';

ALTER TABLE "recurring"."planned_columns"
  ALTER COLUMN "routing" DROP NOT NULL,
  ALTER COLUMN "window_end" DROP NOT NULL;

-- Pas d'acheminement, pas de créneau : les trois sont nuls ensemble, ou
-- l'acheminement et la fin du créneau sont posés ensemble.
ALTER TABLE "recurring"."planned_columns"
  ADD CONSTRAINT "planned_columns_routing_shape" CHECK (
    ("routing" IS NULL AND "window_end" IS NULL AND "window_start" IS NULL)
    OR ("routing" IS NOT NULL AND "window_end" IS NOT NULL)
  );

-- Une colonne manquée peut porter sa cause et sa phrase, ensemble ; le reste
-- ne change pas.
ALTER TABLE "recurring"."planned_columns"
  ADD CONSTRAINT "planned_columns_outcome_shape_v2" CHECK (
    ("status" = 'placed' AND "order_id" IS NOT NULL AND "refusal_cause" IS NULL)
    OR ("status" = 'refused' AND "order_id" IS NULL
      AND "refusal_cause" IS NOT NULL AND "refusal_reason" IS NOT NULL)
    OR ("status" = 'missed' AND "order_id" IS NULL
      AND ("refusal_cause" IS NULL) = ("refusal_reason" IS NULL))
    OR ("status" IN ('draft', 'withdrawn')
      AND "order_id" IS NULL AND "refusal_cause" IS NULL)
  );
ALTER TABLE "recurring"."planned_columns" DROP CONSTRAINT "planned_columns_outcome_shape";

-- Une colonne vivante par société, jour et créneau, pour les colonnes qui ont
-- un créneau ; un créneau sans début (« avant 9 h ») ne se double toujours pas.
CREATE UNIQUE INDEX "planned_columns_one_per_chosen_window" ON "recurring"."planned_columns"
  ("company_id", "service_day", "window_start", "window_end") NULLS NOT DISTINCT
  WHERE "status" <> 'withdrawn' AND "window_end" IS NOT NULL;
DROP INDEX "recurring"."planned_columns_one_per_window";
