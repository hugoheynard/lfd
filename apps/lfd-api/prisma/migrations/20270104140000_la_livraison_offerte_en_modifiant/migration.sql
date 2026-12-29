-- « OFFRIR LA LIVRAISON » EN MODIFIANT UNE COMMANDE (décidé par Hugo le 2026-12-29).
--
-- `orders_delivery_offered_frozen` figeait le port offert à la passation. Il
-- admet désormais UN changement : `false` vers `true`, dans l'écriture qui
-- augmente `revision` — la modification par l'équipe, historisée. Une livraison
-- offerte ne se retire toujours pas, et une écriture hors révision est refusée.
-- Les lignes ne sont pas touchées ; `orders_delivery_offered_waives_fee` tient
-- toujours le frais à zéro.
--
-- Retour arrière : `prisma/rollback/20270104140000_la_livraison_offerte_en_modifiant.sql`.

SET lock_timeout = '5s';

CREATE OR REPLACE FUNCTION "public"."orders_delivery_offered_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."delivery_offered" IS DISTINCT FROM OLD."delivery_offered"
     AND NOT (NEW."delivery_offered" AND NEW."revision" > OLD."revision") THEN
    RAISE EXCEPTION 'Le port offert de la commande % ne se pose que par une modification de la commande, et ne se retire pas.', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
