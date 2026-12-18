-- RETOUR ARRIÈRE de 20261226130000_le_reglement_carte_de_la_facture
-- (documentation/comptabilite/facturation/plan-facture-payee-par-lien.md, lot I1).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- Le code d'avant ignore `invoice_card_settlement` et n'émet aucune facture
-- carte à payer : le retour arrière est d'abord le retour du code seul.
--
-- Retirer la table efface des règlements encaissés : refusé tant qu'une ligne
-- existe. Le geste se décide avec Hugo, et seulement pour revenir à une image
-- qui ne lit pas la table.
BEGIN;

DO $$
DECLARE
  settled BIGINT;
BEGIN
  SELECT count(*) INTO settled FROM "public"."invoice_card_settlement";
  IF settled > 0 THEN
    RAISE EXCEPTION 'Retour arrière refusé : % facture(s) réglée(s) par carte sont rangées dans invoice_card_settlement.', settled;
  END IF;
END;
$$;

DROP TRIGGER "invoice_card_settlement_guard" ON "public"."invoice_card_settlement";
DROP FUNCTION "public"."invoice_card_settlement_guard"();
DROP TABLE "public"."invoice_card_settlement";

-- Le CHECK ne refuse que ce que l'ancien code n'écrit pas : le retirer ne
-- resserre rien.
ALTER TABLE "public"."invoice" DROP CONSTRAINT IF EXISTS "invoice_card_to_pay_has_due_on";

COMMIT;
