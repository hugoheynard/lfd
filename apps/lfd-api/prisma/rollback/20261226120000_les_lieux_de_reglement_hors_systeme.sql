-- Retour arrière de 20261226120000_les_lieux_de_reglement_hors_systeme, après
-- celui de 20261226120100.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Une valeur d'enum ne se retire pas en Postgres : le type garde
-- `shop_till_prepaid` et `third_party_app`. Le script refuse si une commande
-- porte l'une d'elles : son lieu de règlement n'aurait plus de sens pour un
-- code revenu en arrière. Dès la première commande prépayée en production, la
-- migration n'a plus de retour arrière.
BEGIN;

DO $$
DECLARE
  used BIGINT;
BEGIN
  SELECT count(*) INTO used FROM "public"."orders"
   WHERE "settlement_venue"::text IN ('shop_till_prepaid', 'third_party_app');
  IF used > 0 THEN
    RAISE EXCEPTION 'Retour arrière refusé : % commande(s) se règlent prépayées en boutique ou par une application tierce.', used;
  END IF;
END;
$$;

COMMIT;
