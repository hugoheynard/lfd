-- L'INGRÉDIENT SE DÉSIGNE PAR LE CODE DE L'ALLERGÈNE — troisième de quatre passages.
-- Doc : `documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`, § 6.
--
-- 🔴 À déployer SEULEMENT une fois le deuxième passage
-- (`20261229090000_l_ingredient_se_lit_par_le_code_de_l_allergene`) en service : son
-- code écrit les deux colonnes et ne lit que `entry_code`. Il sert encore pendant
-- cette migration, et continue d'enregistrer.
--
-- La clé primaire passe de `(ingredient_id, entry_id)` à `(ingredient_id, entry_code)`,
-- et `entry_id` devient facultatif. Aucune ligne n'est écrite ni effacée ; la clé
-- étrangère reste, et protège encore les lignes qui portent un `entry_id`.
--
-- Revenir au code du deuxième passage ne demande aucune migration, à condition de
-- garder ce dossier : elle reste appliquée. Retour arrière de
-- la base, dans une NOUVELLE migration, une fois ce code-là revenu :
--   UPDATE "pim"."ingredient_allergen" AS link SET "entry_id" = entry."id"
--     FROM "pim"."allergen_entry" AS entry
--    WHERE entry."code" = link."entry_code" AND link."entry_id" IS NULL;
--   ALTER TABLE "pim"."ingredient_allergen"
--     DROP CONSTRAINT "ingredient_allergen_pkey",
--     ALTER COLUMN "entry_id" SET NOT NULL,
--     ADD CONSTRAINT "ingredient_allergen_pkey" PRIMARY KEY ("ingredient_id", "entry_id");
-- Il ne perd rien : l'identifiant se retrouve par le code, unique et gelé. Si un
-- allergène maison cité a été effacé à la main, `SET NOT NULL` échoue et rien n'est
-- appliqué.

-- Mieux vaut échouer en 5 s que faire attendre l'enregistrement d'une fiche.
SET lock_timeout = '5s';

-- Une seule instruction : la table n'est jamais sans clé. Deux lignes au même code
-- feraient échouer l'ensemble, et rien ne serait appliqué.
ALTER TABLE "pim"."ingredient_allergen"
  DROP CONSTRAINT "ingredient_allergen_pkey",
  ALTER COLUMN "entry_id" DROP NOT NULL,
  ADD CONSTRAINT "ingredient_allergen_pkey" PRIMARY KEY ("ingredient_id", "entry_code");
