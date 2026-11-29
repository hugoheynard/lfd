-- LE COMPLÉMENT CONSTATÉ APRÈS COUP — lot P7 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 35 révisé par le § 36.
--
-- 1. `orders_shelf_is_dated_pickup` est RÉÉCRIT : il était écrit
--    `supply = 'planned' OR (retrait daté)`, et refuserait donc un complément
--    livré à la porte. Il devient `supply <> 'shelf' OR (retrait daté)` : la
--    même règle pour `planned` et `shelf`, rien de plus. Retiré puis reposé
--    dans la même transaction : la contrainte n'est jamais absente.
-- 2. `orders_after_the_fact_shape` : un complément est une saisie de l'équipe,
--    pour une journée, port offert, sans rien à encaisser en ligne.
-- 3. `order_supplement` : le lien d'un complément à son origine, sa sorte
--    (`supplement` ; `substitution` pour P7b), la proposition validée qui l'a
--    demandé, qui l'a constaté et pourquoi. Les deux clés étrangères vers
--    `orders` sont en RESTRICT, comme le reliquat.
-- 4. `order_supplement_link_required`, déclencheur DIFFÉRÉ : toute commande
--    `after_the_fact` a sa ligne `order_supplement` au COMMIT, et une ligne
--    `order_supplement` ne vise qu'une commande `after_the_fact`. Le geste
--    écrit la commande puis son lien dans la même transaction, dans un ordre
--    que la clé étrangère impose.
-- 5. `order_supplement_written_once` : la ligne ne se modifie pas.
--
-- ADDITIVE : le CHECK réécrit admet tout ce qu'il admettait (une ligne
-- `planned` ou `shelf` y est jugée comme avant) ; le CHECK neuf ne vise
-- qu'une valeur qu'aucune ligne ne porte ; la table est neuve.
--
-- Retour arrière : supprimer les déclencheurs, la fonction et la table, puis
-- reposer `orders_shelf_is_dated_pickup` dans son écriture d'avant et retirer
-- `orders_after_the_fact_shape` — une fois aucune commande `after_the_fact`
-- en base (un complément validé a été facturé : le garder est la règle).

SET lock_timeout = '5s';

ALTER TABLE "public"."orders"
    DROP CONSTRAINT "orders_shelf_is_dated_pickup",
    ADD CONSTRAINT "orders_shelf_is_dated_pickup" CHECK (
        "supply" <> 'shelf'
        OR ("fulfillment_method" = 'pickup' AND "requested_delivery_date" IS NOT NULL)
    ),
    ADD CONSTRAINT "orders_after_the_fact_shape" CHECK (
        "supply" <> 'after_the_fact'
        OR (
            "placed_by_staff_id" IS NOT NULL
            AND "delivery_offered"
            AND "requested_delivery_date" IS NOT NULL
            AND "payment_status" = 'not_required'
        )
    );

CREATE TABLE "public"."order_supplement" (
    "order_id" TEXT NOT NULL,
    "origin_order_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "proposal_id" TEXT NOT NULL,
    "recorded_by_staff_id" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "reason_code" TEXT NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "order_supplement_pkey" PRIMARY KEY ("order_id"),
    CONSTRAINT "order_supplement_kind_known"
        CHECK ("kind" IN ('supplement', 'substitution')),
    CONSTRAINT "order_supplement_reason_code_known"
        CHECK ("reason_code" IN ('surplus_not_declared', 'other')),
    CONSTRAINT "order_supplement_reason_told"
        CHECK (btrim("reason") <> '' AND char_length("reason") <= 500),
    CONSTRAINT "order_supplement_not_itself"
        CHECK ("origin_order_id" <> "order_id")
);

CREATE UNIQUE INDEX "order_supplement_proposal_id_key"
    ON "public"."order_supplement" ("proposal_id");

CREATE INDEX "order_supplement_origin_order_id_idx"
    ON "public"."order_supplement" ("origin_order_id");

ALTER TABLE "public"."order_supplement"
    ADD CONSTRAINT "order_supplement_order_id_fkey"
        FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "order_supplement_origin_order_id_fkey"
        FOREIGN KEY ("origin_order_id") REFERENCES "public"."orders"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION "public"."order_supplement_link_required"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  target text;
  supply text;
  linked int;
BEGIN
  -- Deux branches : un CASE résoudrait OLD/NEW.order_id sur `orders` et échouerait.
  IF TG_TABLE_NAME = 'orders' THEN
    target := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    target := OLD.order_id;
  ELSE
    target := NEW.order_id;
  END IF;
  SELECT o."supply"::text INTO supply FROM "public"."orders" o WHERE o."id" = target;
  -- La commande a disparu dans la même transaction (une purge) : rien à juger.
  IF supply IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT count(*) INTO linked FROM "public"."order_supplement" WHERE "order_id" = target;
  IF supply = 'after_the_fact' AND linked = 0 THEN
    RAISE EXCEPTION 'order_supplement_link_required: le complément % n''a pas de lien à son origine', target
      USING ERRCODE = 'check_violation';
  END IF;
  IF supply <> 'after_the_fact' AND linked > 0 THEN
    RAISE EXCEPTION 'order_supplement_link_required: la commande % n''est pas un complément constaté après coup', target
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER order_supplement_link_required_on_orders
  AFTER INSERT ON "public"."orders"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (NEW."supply" = 'after_the_fact')
  EXECUTE FUNCTION "public"."order_supplement_link_required"();

CREATE CONSTRAINT TRIGGER order_supplement_link_required_on_links
  AFTER INSERT OR DELETE ON "public"."order_supplement"
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION "public"."order_supplement_link_required"();

CREATE FUNCTION "public"."order_supplement_written_once"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'order_supplement_written_once: le lien du complément % ne se modifie pas', OLD.order_id
    USING ERRCODE = 'check_violation';
END $$;

CREATE TRIGGER order_supplement_written_once
  BEFORE UPDATE ON "public"."order_supplement"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."order_supplement_written_once"();
