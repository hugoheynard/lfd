-- L'INGRÉDIENT RETIENT LE CODE DE L'ALLERGÈNE — premier de quatre passages.
-- Doc : `documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`, § 6.
--
-- ADDITIVE : une colonne nullable, remplie depuis le lien existant, et un
-- déclencheur. `entry_id`, sa clé étrangère et la clé primaire ne bougent pas :
-- le code d'avant lit et écrit la table comme avant, sans remplir la colonne.
-- Les lignes qu'il écrit pendant le déploiement restent donc vides ; le passage
-- suivant les remplit avant que quoi que ce soit ne lise la colonne.
--
-- Le remplissage fait avancer une fois le numéro du référentiel : les contenus en
-- cache se relisent, à l'identique.
--
-- Retour arrière, dans une NOUVELLE migration, le code qui écrit la colonne parti
-- d'abord :
--   ALTER TABLE "pim"."ingredient_allergen" DROP COLUMN "entry_code";
--   DROP TRIGGER allergen_entry_code_lock ON "pim"."allergen_entry";
--   DROP FUNCTION "pim"."refuse_allergen_code_change"();
-- Il ne perd rien : le code se retrouve par `entry_id`.

-- Mieux vaut échouer en 5 s que faire attendre l'enregistrement d'une fiche.
SET lock_timeout = '5s';

-- 1. LE CODE D'UN ALLERGÈNE MAISON NE CHANGE PLUS. Il est recopié dans les
--    ingrédients : réécrit ici seul, il laisserait des déclarations d'allergènes
--    orphelines. Aucun geste de l'application ne le change. Celui d'un allergène
--    officiel est déjà gelé par `allergen_entry_official_lock`.
CREATE FUNCTION "pim"."refuse_allergen_code_change"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'allergène % : son code est une identité et ne change pas', OLD.code
    USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER allergen_entry_code_lock
  BEFORE UPDATE ON "pim"."allergen_entry"
  FOR EACH ROW WHEN (NOT OLD.official AND NEW.code IS DISTINCT FROM OLD.code)
  EXECUTE FUNCTION "pim"."refuse_allergen_code_change"();

-- 2. LA COLONNE, remplie depuis le lien.
ALTER TABLE "pim"."ingredient_allergen" ADD COLUMN "entry_code" TEXT;

UPDATE "pim"."ingredient_allergen" AS link
   SET "entry_code" = entry."code"
  FROM "pim"."allergen_entry" AS entry
 WHERE entry."id" = link."entry_id";

-- 3. LE CONTRÔLE : aucune ligne n'est restée sans code, ou rien n'est appliqué.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "pim"."ingredient_allergen" WHERE "entry_code" IS NULL) THEN
    RAISE EXCEPTION 'ingredient_allergen : des lignes sont restées sans code';
  END IF;
END $$;
