-- LES FAMILLES D'ACTIVITÉ, RÉGLABLES — lot F1 de
-- documentation/commandes/plan-familles-d-activite.md, § 2.2.
--
-- 1. `public.activity_families` : une famille = un nom + des débuts de code
--    NAF normalisés (sans point ni espace, en majuscules). L'invariant « aucun
--    début n'est le début d'un autre » est tenu par l'agrégat
--    `ActivityFamilyCatalog`, qui porte sur l'ensemble.
-- 2. Elle sème les quatre familles que la coupe « Activité » des audiences
--    portait dans le code, avec leurs clés et leur ordre : la coupe garde ses
--    clés et ses chiffres le jour du déploiement. 55, 561, 562, 5630, 4711,
--    472, 1071 : aucun n'est le début d'un autre.
--
-- ADDITIVE : une table neuve, aucune colonne existante touchée.
--
-- Retour arrière : `DROP TABLE "public"."activity_families";` — rien d'autre
-- n'en dépend en base. Le code d'avant ne la lit pas.

CREATE TABLE "public"."activity_families" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "prefixes" TEXT[],
    "position" INTEGER NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "activity_families_pkey" PRIMARY KEY ("id")
);

INSERT INTO "public"."activity_families"
    ("id", "label", "prefixes", "position", "created_at", "updated_at")
VALUES
    ('hospitality', 'Hôtellerie', ARRAY['55'], 0, now(), now()),
    ('restaurant', 'Restauration', ARRAY['561', '562'], 1, now(), now()),
    ('cafe_bar', 'Café, bar', ARRAY['5630'], 2, now(), now()),
    ('food_retail', 'Commerce alimentaire', ARRAY['4711', '472', '1071'], 3, now(), now());
