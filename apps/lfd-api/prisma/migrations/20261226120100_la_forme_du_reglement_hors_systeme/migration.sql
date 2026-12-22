-- ───────────────────────────────────────────────────────────────────────────
-- LA FORME DU RÈGLEMENT HORS SYSTÈME — l'application tierce, et ce que la base
-- refuse.
--
-- Plan documentation/commandes/passation/plan-modes-de-reglement-particulier.md,
-- § 2 et § 3.2 (lot B1). ADDITIVE : trois colonnes nullables ; aucune ligne
-- existante ne porte de lieu neuf, le CHECK neuf ne refuse rien de ce qui est
-- en base, et le CHECK du no-show s'élargit.
--
-- 1. `orders_third_party_shape` : le nom de l'application est posé si et
--    seulement si le lieu est `third_party_app` ; l'id et la référence
--    n'existent que sur ce lieu. Les `IS NOT NULL` ferment le trou du `NULL`.
--    Un blanc est refusé : une référence vide serait figée vide et ne se
--    compléterait plus.
-- 2. `orders_settlement_venue_frozen` : supprimé puis recréé, pour écouter les
--    trois colonnes neuves. Le lieu est figé ; tout lieu hors système reste
--    `not_required` ; l'id et le nom de l'application ne changent jamais ; la
--    référence ne passe que de `NULL` à une valeur. Comparaisons en
--    `IS DISTINCT FROM` seulement : un `<>` laisserait passer `valeur → NULL`.
-- 3. `orders_no_show_shop_till` est remplacé par `orders_no_show_outside_us` :
--    `no_show` vaut sur tout lieu hors système (décidé par Hugo le 2026-12-18 :
--    un no-show prépayé n'est pas remboursé).
--
-- `orders_shop_till_shape` reste tel quel : `settlement_venue IS NULL OR (…)`
-- couvre déjà les lieux neufs.
--
-- Retour arrière : `prisma/rollback/20261226120100_la_forme_du_reglement_hors_systeme.sql`.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
  ADD COLUMN "third_party_app_id" TEXT,
  ADD COLUMN "third_party_app_name" TEXT,
  ADD COLUMN "third_party_order_reference" TEXT;

ALTER TABLE "public"."orders"
  ADD CONSTRAINT "orders_third_party_shape" CHECK (
    (
      "settlement_venue" IS NOT NULL AND "settlement_venue" = 'third_party_app'
      AND "third_party_app_name" IS NOT NULL
      AND btrim("third_party_app_name") <> ''
      AND char_length("third_party_app_name") <= 60
      AND ("third_party_app_id" IS NULL OR btrim("third_party_app_id") <> '')
      AND (
        "third_party_order_reference" IS NULL
        OR (btrim("third_party_order_reference") <> ''
            AND char_length("third_party_order_reference") <= 80)
      )
    )
    OR (
      ("settlement_venue" IS NULL OR "settlement_venue" <> 'third_party_app')
      AND "third_party_app_id" IS NULL
      AND "third_party_app_name" IS NULL
      AND "third_party_order_reference" IS NULL
    )
  ) NOT VALID;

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

DROP TRIGGER "orders_settlement_venue_frozen" ON "public"."orders";

CREATE TRIGGER "orders_settlement_venue_frozen"
  BEFORE UPDATE OF "settlement_venue", "payment_status", "third_party_app_id",
    "third_party_app_name", "third_party_order_reference" ON "public"."orders"
  FOR EACH ROW EXECUTE FUNCTION "public"."orders_settlement_outside_us_frozen"();

ALTER TABLE "public"."orders"
  DROP CONSTRAINT "orders_no_show_shop_till",
  ADD CONSTRAINT "orders_no_show_outside_us" CHECK (
    "status" <> 'no_show' OR "settlement_venue" IS NOT NULL
  ) NOT VALID;

