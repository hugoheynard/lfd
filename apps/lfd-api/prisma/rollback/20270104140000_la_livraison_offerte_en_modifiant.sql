-- Retour arrière de `20270104140000_la_livraison_offerte_en_modifiant` : le port
-- offert redevient figé à la passation. Le déclencheur ne juge que les écritures à
-- venir : une livraison déjà offerte en modifiant le reste.

CREATE OR REPLACE FUNCTION "public"."orders_delivery_offered_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."delivery_offered" IS DISTINCT FROM OLD."delivery_offered" THEN
    RAISE EXCEPTION 'Le port offert de la commande % est figé à la passation : il ne se modifie pas.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
