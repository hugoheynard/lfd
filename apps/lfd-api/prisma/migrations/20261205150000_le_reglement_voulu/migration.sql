-- LE RÈGLEMENT VOULU À LA PASSATION (lot Z1)
-- (documentation/comptabilite/facturation/plan-commandes-a-zero-et-offertes.md, § 2.1).
--
-- `orders.intended_settlement` garde ce que la passation a décidé — `account`
-- (au compte) ou `card` — AVANT que `deferPayment()` ne passe toute commande
-- à zéro en `not_required`. C'est elle qui distingue une vente au compte
-- ramenée à zéro par une remise (régime `account`, facturée) d'un panier
-- tombé à zéro (régime `free`).
--
-- ADDITIVE, aucune ligne réécrite : la colonne est nullable, et `NULL` (toute
-- commande d'avant) garde le régime d'aujourd'hui. Rien ne bascule au
-- déploiement, aucun cycle clos ne bouge.
--
-- Figée à la passation : un déclencheur refuse sa modification.
--
-- Retour arrière : `prisma/rollback/20261205150000_le_reglement_voulu.sql`.

SET lock_timeout = '5s';

CREATE TYPE "public"."IntendedSettlement" AS ENUM ('account', 'card');

ALTER TABLE "public"."orders"
  ADD COLUMN "intended_settlement" "public"."IntendedSettlement";

CREATE FUNCTION "public"."orders_intended_settlement_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."intended_settlement" IS DISTINCT FROM OLD."intended_settlement" THEN
    RAISE EXCEPTION 'Le règlement voulu de la commande % est figé à la passation : il ne se modifie pas.', OLD."order_number"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "orders_intended_settlement_frozen"
  BEFORE UPDATE OF "intended_settlement" ON "public"."orders"
  FOR EACH ROW EXECUTE FUNCTION "public"."orders_intended_settlement_frozen"();
