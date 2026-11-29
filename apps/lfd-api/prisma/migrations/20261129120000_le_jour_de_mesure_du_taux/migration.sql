-- LE JOUR DE MESURE DU TAUX — lot P10 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 23
-- (« Depuis quand on mesure »).
--
-- Le taux de commandes sans rattrapage n'a de sens qu'à partir du jour où les
-- rattrapages sont tracés. Ce jour est une DONNÉE de la base, pas une
-- constante du code : écrit par cette migration, il vaut l'instant du
-- déploiement en production, et celui de la migration en dev. Une période
-- qui finit avant se lit « non mesurée », jamais 100 %.
--
-- UNE SEULE LIGNE, par la structure : la clé primaire est une constante que
-- le CHECK fixe à `measure`. Une seconde ligne heurterait la clé.
--
-- ADDITIVE : une table neuve, sans clé étrangère, que personne n'écrit hors
-- de cette migration. Aucune table existante ne change.
--
-- Retour arrière : supprimer la table.

CREATE TABLE "public"."accounting_adjustment_measure" (
    "id" TEXT NOT NULL,
    "measured_from" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "accounting_adjustment_measure_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounting_adjustment_measure_single_row" CHECK ("id" = 'measure')
);

INSERT INTO "public"."accounting_adjustment_measure" ("id", "measured_from")
VALUES ('measure', now());
