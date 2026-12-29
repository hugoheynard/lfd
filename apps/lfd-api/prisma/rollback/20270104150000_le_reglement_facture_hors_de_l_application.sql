-- RETOUR ARRIÈRE de 20270104150000_le_reglement_facture_hors_de_l_application.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Une valeur d'enum ne se retire pas en
-- Postgres : le type garde `billed_outside`. Le script ne fait que REFUSER si une
-- commande la porte : le code d'avant échouerait à lire les listes qui la contiennent
-- (jour, fournil, tournées). Ne jamais redescendre alors sous le code qui la connaît.

DO $$
DECLARE
  used BIGINT;
BEGIN
  SELECT count(*) INTO used FROM "public"."orders"
   WHERE "settlement_venue"::text = 'billed_outside';
  IF used > 0 THEN
    RAISE EXCEPTION 'Retour arrière refusé : % commande(s) sont facturées hors de l''application.', used;
  END IF;
END $$;
