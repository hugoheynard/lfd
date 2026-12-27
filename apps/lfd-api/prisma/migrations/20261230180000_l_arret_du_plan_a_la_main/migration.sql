-- L'ARRÊT DU PLAN, AUTOMATIQUE OU À LA MAIN — Production › Arrêt du plan
-- (documentation/fournil/plan-arret-manuel.md, M1).
--
-- Une ligne au plus, clé naturelle `house`. Ligne absente : automatique, donc
-- déployer ne change rien. Aucune ligne insérée, aucun droit accordé : la page
-- se lit et s'écrit sous `production_settings`.
--
-- L'ancienne colonne `production_settings.close_mode` n'est ni relue ni
-- touchée : elle peut porter un « manual » d'avant le 2026-10-21, qui
-- rétablirait un vieux choix.
--
-- Le secours du mode manuel nomme son jour (1 = la veille, 0 = le jour même)
-- et son heure de Paris. La contrainte `fallback` tient les trois colonnes
-- ensemble : jour et heure en manuel, aucun des deux en automatique. Elle
-- écrit `IS NOT NULL` partout, parce qu'un CHECK qui vaut NULL passe.
--
-- ADDITIVE : une table neuve du schéma `production`.
--
-- Retour arrière : `prisma/rollback/20261230180000_l_arret_du_plan_a_la_main.sql`.
SET lock_timeout = '5s';

CREATE TABLE "production"."production_plan_arrest_setting" (
    "key" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "fallback_days_before" SMALLINT,
    "fallback_time" VARCHAR(5),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_by_staff_id" TEXT NOT NULL,
    "updated_by_name" TEXT,

    CONSTRAINT "production_plan_arrest_setting_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "production_plan_arrest_setting_single_row" CHECK ("key" = 'house'),
    CONSTRAINT "production_plan_arrest_setting_mode" CHECK ("mode" IN ('automatic', 'manual')),
    CONSTRAINT "production_plan_arrest_setting_fallback" CHECK (
        (
            "mode" = 'automatic'
            AND "fallback_days_before" IS NULL
            AND "fallback_time" IS NULL
        )
        OR (
            "mode" = 'manual'
            AND "fallback_days_before" IS NOT NULL
            AND "fallback_days_before" IN (0, 1)
            AND "fallback_time" IS NOT NULL
            AND "fallback_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        )
    )
);
