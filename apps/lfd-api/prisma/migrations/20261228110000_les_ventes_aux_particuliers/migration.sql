-- LES VENTES AUX PARTICULIERS — une commande en ligne d'un particulier, payée
-- par carte et livrée, devient une vente enregistrée ; ses remboursements, des
-- mouvements (documentation/comptabilite/facturation/plan-factures-des-particuliers.md,
-- § 2.1 et § 2.2 ; décidé par Hugo le 2026-12-22).
--
-- 1. QUATRE TABLES NEUVES, vides : la vente, ses mouvements, la date de départ
--    de chaque société, la file des ventes à reprendre. Rien ne s'enregistre
--    tant que la comptabilité n'a pas posé la date de départ, à l'écran.
-- 2. LE GEL DU SOLDE (`orders_billable_frozen`) compte la vente enregistrée
--    parmi les engagements. La fonction repart mot pour mot de sa définition
--    de `20261025160000`, la seule avant celle-ci (relu le 2026-12-22) ; le
--    déclencheur ne change pas.
--
-- ADDITIVE : aucune ligne existante écrite, aucun droit accordé. L'image en
-- ligne ignore les tables ; sans vente, le gel se comporte comme hier.
--
-- `retail_sale.payment_accounts` et `retail_sale_movement.payment_account`
-- citent des comptes du bloc `payment`, qui en tient la liste : aucun CHECK
-- ne la recopie ici.
--
-- Retour arrière : `prisma/rollback/20261228110000_les_ventes_aux_particuliers.sql`.

SET lock_timeout = '5s';

-- Les montants par taux d'une ligne tiennent entre eux et font ses totaux.
CREATE FUNCTION "public"."retail_sale_rates_ok"(rates JSONB, ht BIGINT, vat BIGINT, ttc BIGINT)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN jsonb_typeof(rates) <> 'array' THEN false ELSE COALESCE((
    SELECT sum(r."htCents") = ht
       AND sum(r."vatCents") = vat
       AND sum(r."ttcCents") = ttc
       AND count(DISTINCT r."rate") = count(*)
       AND bool_and(COALESCE(
             r."rate" >= 0 AND r."htCents" >= 0 AND r."vatCents" >= 0
             AND r."ttcCents" > 0 AND r."htCents" + r."vatCents" = r."ttcCents", false))
      FROM jsonb_to_recordset(rates)
        AS r("rate" NUMERIC, "htCents" BIGINT, "vatCents" BIGINT, "ttcCents" BIGINT)
  ), false) END;
$$;

CREATE TABLE "public"."retail_sale" (
    "id"                  TEXT NOT NULL,
    "order_id"            TEXT NOT NULL,
    "order_number"        TEXT NOT NULL,
    "legal_entity_id"     TEXT NOT NULL,
    "settled_on"          DATE NOT NULL,
    "ht_cents"            INTEGER NOT NULL,
    "vat_cents"           INTEGER NOT NULL,
    "ttc_cents"           INTEGER NOT NULL,
    "amounts_by_rate"     JSONB NOT NULL,
    "payment_accounts"    TEXT[] NOT NULL,
    "absorbed_refund_ids" TEXT[] NOT NULL,
    "recorded_at"         TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "retail_sale_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "retail_sale_amounts" CHECK (
        "ttc_cents" > 0
        AND "ht_cents" + "vat_cents" = "ttc_cents"
        AND "public"."retail_sale_rates_ok"("amounts_by_rate", "ht_cents", "vat_cents", "ttc_cents")),
    CONSTRAINT "retail_sale_payment_accounts" CHECK (
        cardinality("payment_accounts") > 0
        AND array_position("payment_accounts", NULL) IS NULL
        AND array_position("payment_accounts", '') IS NULL)
);

CREATE UNIQUE INDEX "retail_sale_order_id_key" ON "public"."retail_sale"("order_id");
CREATE INDEX "retail_sale_legal_entity_id_idx" ON "public"."retail_sale"("legal_entity_id");

ALTER TABLE "public"."retail_sale"
    ADD CONSTRAINT "retail_sale_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "public"."retail_sale_movement" (
    "id"              TEXT NOT NULL,
    "retail_sale_id"  TEXT NOT NULL,
    "refund_id"       TEXT NOT NULL,
    "kind"            TEXT NOT NULL,
    "ht_cents"        INTEGER NOT NULL,
    "vat_cents"       INTEGER NOT NULL,
    "ttc_cents"       INTEGER NOT NULL,
    "amounts_by_rate" JSONB NOT NULL,
    "payment_account" TEXT NOT NULL,
    "recorded_at"     TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "retail_sale_movement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "retail_sale_movement_kind" CHECK ("kind" IN ('refund', 'cancellation')),
    CONSTRAINT "retail_sale_movement_amounts" CHECK (
        "ttc_cents" > 0
        AND "ht_cents" + "vat_cents" = "ttc_cents"
        AND "public"."retail_sale_rates_ok"("amounts_by_rate", "ht_cents", "vat_cents", "ttc_cents")),
    CONSTRAINT "retail_sale_movement_payment_account" CHECK ("payment_account" <> '')
);

CREATE UNIQUE INDEX "retail_sale_movement_refund_id_kind_key" ON "public"."retail_sale_movement"("refund_id", "kind");
CREATE INDEX "retail_sale_movement_retail_sale_id_idx" ON "public"."retail_sale_movement"("retail_sale_id");

ALTER TABLE "public"."retail_sale_movement"
    ADD CONSTRAINT "retail_sale_movement_retail_sale_id_fkey"
    FOREIGN KEY ("retail_sale_id") REFERENCES "public"."retail_sale"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "public"."retail_sale_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'retail_sale_immutable: une vente enregistrée et ses mouvements ne se modifient ni ne s''effacent'
    USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "retail_sale_immutable"
    BEFORE UPDATE OR DELETE ON "public"."retail_sale"
    FOR EACH ROW EXECUTE FUNCTION "public"."retail_sale_immutable"();

CREATE TRIGGER "retail_sale_movement_immutable"
    BEFORE UPDATE OR DELETE ON "public"."retail_sale_movement"
    FOR EACH ROW EXECUTE FUNCTION "public"."retail_sale_immutable"();

CREATE TABLE "public"."retail_sales_start" (
    "legal_entity_id" TEXT NOT NULL,
    "starts_on"       DATE,
    "set_at"          TIMESTAMPTZ(3) NOT NULL,
    "set_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "retail_sales_start_pkey" PRIMARY KEY ("legal_entity_id")
);

-- Figée dès la première vente : la date dit lesquelles sont comptées.
CREATE FUNCTION "public"."retail_sales_start_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'DELETE'
      OR NEW."starts_on" IS DISTINCT FROM OLD."starts_on"
      OR NEW."legal_entity_id" IS DISTINCT FROM OLD."legal_entity_id")
     AND EXISTS (SELECT 1 FROM "public"."retail_sale" rs
                  WHERE rs."legal_entity_id" = OLD."legal_entity_id") THEN
    RAISE EXCEPTION 'retail_sales_start_frozen: la date de départ ne change plus après la première vente'
      USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "retail_sales_start_frozen"
    BEFORE UPDATE OR DELETE ON "public"."retail_sales_start"
    FOR EACH ROW EXECUTE FUNCTION "public"."retail_sales_start_frozen"();

CREATE TABLE "public"."unrecorded_retail_sale" (
    "order_id"        TEXT NOT NULL,
    "order_number"    TEXT NOT NULL,
    "legal_entity_id" TEXT,
    "placed_on"       DATE NOT NULL,
    "reason"          TEXT NOT NULL,
    "message"         TEXT NOT NULL,
    "reported_at"     TIMESTAMPTZ(3) NOT NULL,
    "closed_at"       TIMESTAMPTZ(3),

    CONSTRAINT "unrecorded_retail_sale_pkey" PRIMARY KEY ("order_id"),
    CONSTRAINT "unrecorded_retail_sale_said" CHECK ("reason" <> '' AND "message" <> '')
);

CREATE INDEX "unrecorded_retail_sale_closed_at_idx" ON "public"."unrecorded_retail_sale"("closed_at");

ALTER TABLE "public"."unrecorded_retail_sale"
    ADD CONSTRAINT "unrecorded_retail_sale_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE OR REPLACE FUNCTION "public"."orders_billable_frozen"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."billable_total_cents" IS NOT NULL
     AND (NEW."billable_subtotal_cents" IS DISTINCT FROM OLD."billable_subtotal_cents"
       OR NEW."billable_discount_cents" IS DISTINCT FROM OLD."billable_discount_cents"
       OR NEW."billable_voucher_discount_cents" IS DISTINCT FROM OLD."billable_voucher_discount_cents"
       OR NEW."billable_delivery_fee_cents" IS DISTINCT FROM OLD."billable_delivery_fee_cents"
       OR NEW."billable_late_fee_cents" IS DISTINCT FROM OLD."billable_late_fee_cents"
       OR NEW."billable_vat_cents" IS DISTINCT FROM OLD."billable_vat_cents"
       OR NEW."billable_vat_shares" IS DISTINCT FROM OLD."billable_vat_shares"
       OR NEW."billable_total_cents" IS DISTINCT FROM OLD."billable_total_cents"
       OR NEW."settled_on" IS DISTINCT FROM OLD."settled_on")
     AND (EXISTS (SELECT 1 FROM "public"."invoice_order" io WHERE io."order_id" = OLD."id")
       OR EXISTS (SELECT 1 FROM "public"."billing_statement_order" bso
                    JOIN "public"."billing_statement" bs ON bs."id" = bso."statement_id"
                   WHERE bso."order_id" = OLD."id" AND bs."status" = 'active')
       OR EXISTS (SELECT 1 FROM "public"."order_collection" oc
                   WHERE oc."order_id" = OLD."id" AND oc."state" NOT IN ('due', 'excluded'))
       OR EXISTS (SELECT 1 FROM "public"."retail_sale" rs WHERE rs."order_id" = OLD."id")) THEN
    RAISE EXCEPTION
      'Les montants facturables de la commande % sont engagés (facture, relevé, prélèvement ou vente enregistrée) et ne changent plus : un écart se corrige par un avoir ou un remboursement.',
      OLD."order_number"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
