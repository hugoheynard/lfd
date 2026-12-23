-- L'INGRÉDIENT SE LIT PAR LE CODE DE L'ALLERGÈNE — deuxième de quatre passages.
-- Doc : `documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`, § 6.
--
-- 🔴 À déployer SEULEMENT une fois le premier passage
-- (`20261228160000_l_ingredient_retient_le_code_de_l_allergene`) en service : c'est
-- son code qui écrit la colonne, et il sert encore pendant cette migration.
--
-- Elle remplit les lignes écrites sans code pendant le premier déploiement, puis
-- rend la colonne obligatoire. `entry_id` et sa clé étrangère ne bougent pas.
--
-- Retour arrière, dans une NOUVELLE migration :
--   ALTER TABLE "pim"."ingredient_allergen" ALTER COLUMN "entry_code" DROP NOT NULL;
-- Il ne perd rien. Revenir au code du premier passage n'en demande pas : il écrit
-- déjà la colonne.

-- Mieux vaut échouer en 5 s que faire attendre l'enregistrement d'une fiche.
SET lock_timeout = '5s';

UPDATE "pim"."ingredient_allergen" AS link
   SET "entry_code" = entry."code"
  FROM "pim"."allergen_entry" AS entry
 WHERE entry."id" = link."entry_id"
   AND link."entry_code" IS NULL;

-- Échoue, et n'applique rien, s'il restait une ligne sans code.
ALTER TABLE "pim"."ingredient_allergen" ALTER COLUMN "entry_code" SET NOT NULL;
