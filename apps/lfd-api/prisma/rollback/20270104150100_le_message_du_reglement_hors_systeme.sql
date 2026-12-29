-- RETOUR ARRIÈRE de 20270104150100_le_message_du_reglement_hors_systeme.
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. Remet le message d'avant ; aucun refus ne
-- change.

CREATE OR REPLACE FUNCTION "public"."orders_settlement_outside_us_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."settlement_venue" IS DISTINCT FROM OLD."settlement_venue" THEN
    RAISE EXCEPTION 'Le lieu de règlement de la commande % est figé à la passation : il ne se modifie pas.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."settlement_venue" = 'shop_till'
     AND NEW."payment_status" IS DISTINCT FROM 'not_required' THEN
    RAISE EXCEPTION 'La commande % se règle à la caisse de la boutique : son règlement reste « non requis » chez nous, annulation comprise.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."settlement_venue" IS NOT NULL
     AND NEW."payment_status" IS DISTINCT FROM 'not_required' THEN
    RAISE EXCEPTION 'La commande % est déjà réglée hors de notre système : son règlement reste « non requis » chez nous, annulation comprise.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."third_party_app_id" IS DISTINCT FROM OLD."third_party_app_id"
     OR NEW."third_party_app_name" IS DISTINCT FROM OLD."third_party_app_name" THEN
    RAISE EXCEPTION 'L''application tierce de la commande % est figée à la passation : elle ne se modifie pas.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD."third_party_order_reference" IS NOT NULL
     AND NEW."third_party_order_reference" IS DISTINCT FROM OLD."third_party_order_reference" THEN
    RAISE EXCEPTION 'La référence de l''application tierce de la commande % est déjà notée : elle ne se réécrit pas.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
