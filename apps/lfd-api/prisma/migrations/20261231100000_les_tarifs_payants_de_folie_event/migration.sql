-- LES TARIFS PAYANTS DE FOLIE EVENT — lot E4.2
-- documentation/folie-event/plan-e4.md, § 5.1, § 5.5 et § 8.
--
-- Un tarif porte désormais :
-- - `vat_rate_percent` : son EXCEPTION au taux de l'événement, facultative ;
--   le taux exigé à la publication se résout dans le domaine, pas ici ;
-- - `floor_cents`, `ceiling_cents` : les bornes que rien ne dépasse,
--   `floor <= price <= ceiling` quand elles sont posées ;
-- - `hidden` : un tarif qu'un code promo ouvre.
-- Le tarif modèle d'un rendez-vous porte les mêmes colonnes, que ses dates
-- recopient.
--
-- `ticket_type_price_step` : l'échelle de prix d'un tarif. Une marche part
-- d'un seuil de billets payés OU d'un instant, jamais des deux ; son prix
-- tient dans les bornes de son tarif. Les bornes sont sur une autre table :
-- un déclencheur différé le vérifie à la fin de la transaction, quand la
-- marche ou les bornes changent, pour que l'ordre des écritures d'un même
-- geste ne compte pas. Une marche retirée porte `archived_at` ; un
-- déclencheur refuse tout DELETE.
--
-- ⚠️ Additive : une table, des colonnes facultatives ou à défaut, des
-- contraintes qu'aucune ligne existante ne viole (bornes nulles partout). Au
-- retour arrière, elles restent ; une API plus ancienne ignore taux, bornes et
-- marches, et n'en vend aucune : la vente payante est encore fermée.

ALTER TABLE "folie_event"."ticket_type"
  ADD COLUMN "vat_rate_percent" DECIMAL(5,2),
  ADD COLUMN "floor_cents" INTEGER,
  ADD COLUMN "ceiling_cents" INTEGER,
  ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "folie_event"."ticket_type"
  ADD CONSTRAINT "ticket_type_vat_rate_percent_within" CHECK ("vat_rate_percent" IS NULL OR ("vat_rate_percent" >= 0 AND "vat_rate_percent" <= 100)),
  ADD CONSTRAINT "ticket_type_price_within_bounds" CHECK (
    ("floor_cents" IS NULL OR ("floor_cents" >= 0 AND "floor_cents" <= "price_cents"))
    AND ("ceiling_cents" IS NULL OR "ceiling_cents" >= "price_cents")
  );

ALTER TABLE "folie_event"."recurring_ticket_type"
  ADD COLUMN "vat_rate_percent" DECIMAL(5,2),
  ADD COLUMN "floor_cents" INTEGER,
  ADD COLUMN "ceiling_cents" INTEGER,
  ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "folie_event"."recurring_ticket_type"
  ADD CONSTRAINT "recurring_ticket_type_vat_rate_percent_within" CHECK ("vat_rate_percent" IS NULL OR ("vat_rate_percent" >= 0 AND "vat_rate_percent" <= 100)),
  ADD CONSTRAINT "recurring_ticket_type_price_within_bounds" CHECK (
    ("floor_cents" IS NULL OR ("floor_cents" >= 0 AND "floor_cents" <= "price_cents"))
    AND ("ceiling_cents" IS NULL OR "ceiling_cents" >= "price_cents")
  );

CREATE TABLE "folie_event"."ticket_type_price_step" (
    "id" TEXT NOT NULL,
    "ticket_type_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "from_rank" INTEGER,
    "from_at" TIMESTAMPTZ(3),
    "price_cents" INTEGER NOT NULL,
    "manual_by" TEXT,
    "archived_at" TIMESTAMPTZ(3),

    CONSTRAINT "ticket_type_price_step_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ticket_type_price_step_from" CHECK (("from_rank" IS NULL) <> ("from_at" IS NULL)),
    CONSTRAINT "ticket_type_price_step_rank_positive" CHECK ("from_rank" IS NULL OR "from_rank" >= 1),
    CONSTRAINT "ticket_type_price_step_price_not_negative" CHECK ("price_cents" >= 0),
    CONSTRAINT "ticket_type_price_step_manual_dated" CHECK ("manual_by" IS NULL OR "from_at" IS NOT NULL)
);

CREATE INDEX "ticket_type_price_step_ticket_type_id_idx" ON "folie_event"."ticket_type_price_step"("ticket_type_id");
ALTER TABLE "folie_event"."ticket_type_price_step" ADD CONSTRAINT "ticket_type_price_step_ticket_type_id_fkey" FOREIGN KEY ("ticket_type_id") REFERENCES "folie_event"."ticket_type"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Les marches en service d'un tarif tiennent dans ses bornes. Une fonction
-- par table : `NEW` n'a pas les mêmes colonnes des deux côtés.
CREATE FUNCTION "folie_event"."assert_ticket_type_steps_within"(type_id TEXT) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "folie_event"."ticket_type_price_step" s
    JOIN "folie_event"."ticket_type" t ON t."id" = s."ticket_type_id"
    WHERE s."ticket_type_id" = type_id
      AND s."archived_at" IS NULL
      AND ((t."floor_cents" IS NOT NULL AND s."price_cents" < t."floor_cents")
        OR (t."ceiling_cents" IS NOT NULL AND s."price_cents" > t."ceiling_cents"))
  ) THEN
    RAISE EXCEPTION 'folie_event.ticket_type_price_step : une marche sort des bornes de son tarif (%).', type_id;
  END IF;
END;
$$;

CREATE FUNCTION "folie_event"."ticket_type_price_step_within"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "folie_event"."assert_ticket_type_steps_within"(NEW."ticket_type_id");
  RETURN NULL;
END;
$$;

CREATE FUNCTION "folie_event"."ticket_type_bounds_hold_steps"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "folie_event"."assert_ticket_type_steps_within"(NEW."id");
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "ticket_type_price_step_within"
  AFTER INSERT OR UPDATE ON "folie_event"."ticket_type_price_step"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_type_price_step_within"();

CREATE CONSTRAINT TRIGGER "ticket_type_bounds_hold_steps"
  AFTER UPDATE OF "floor_cents", "ceiling_cents" ON "folie_event"."ticket_type"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_type_bounds_hold_steps"();

CREATE FUNCTION "folie_event"."ticket_type_price_step_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.ticket_type_price_step ne se supprime pas : retirez la marche de l''échelle.';
END;
$$;

CREATE TRIGGER "ticket_type_price_step_kept"
  BEFORE DELETE ON "folie_event"."ticket_type_price_step"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."ticket_type_price_step_kept"();
