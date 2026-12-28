-- Les bons de commande d'un événement, par fournisseur et par version
-- (documentation/evenements/plan-bons-de-commande.md, § 4).
--
-- ADDITIVE : deux tables neuves et vides, une fonction et un déclencheur sur
-- elles. Aucune table existante n'est modifiée ; aucune clé étrangère ne sort de
-- `events`. Le code d'avant n'en lit rien.
--
-- ⚠️ Un CHECK qui vaut NULL passe : chaque branche dit `IS NOT NULL` avant de
-- lire une colonne qui peut manquer.

CREATE TABLE "events"."purchase_order_counter" (
  "year"      INTEGER PRIMARY KEY,
  "last_rank" INTEGER NOT NULL,
  CONSTRAINT "purchase_order_counter_rank_positive" CHECK ("last_rank" > 0)
);

CREATE TABLE "events"."purchase_order" (
  "id"                  TEXT PRIMARY KEY,
  "order_id"            TEXT NOT NULL,
  "supplier_id"         TEXT NOT NULL,
  "number"              TEXT NOT NULL,
  "version"             INTEGER NOT NULL,
  "status"              TEXT NOT NULL,
  "content"             JSONB NOT NULL,
  "recipient_name"      TEXT,
  "recipient_phone"     TEXT,
  "delivery_address"    JSONB,
  "recipient_erased_at" TIMESTAMPTZ(6),
  "issued_by"           TEXT NOT NULL,
  "issued_at"           TIMESTAMPTZ(6) NOT NULL,
  "closed_by"           TEXT,
  "closed_at"           TIMESTAMPTZ(6),
  CONSTRAINT "purchase_order_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "events"."event_order" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchase_order_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "events"."supplier" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "purchase_order_number_shape" CHECK ("number" ~ '^BC-[0-9]{4}-[0-9]{4,}$'),
  CONSTRAINT "purchase_order_version_positive" CHECK ("version" > 0),
  CONSTRAINT "purchase_order_content_object" CHECK (jsonb_typeof("content") = 'object'),
  -- En vigueur, ou refermé par quelqu'un à un instant.
  CONSTRAINT "purchase_order_status_shape" CHECK (
    ("status" = 'issued' AND num_nonnulls("closed_by", "closed_at") = 0)
    OR
    ("status" IN ('replaced', 'cancelled') AND num_nonnulls("closed_by", "closed_at") = 2)
  ),
  -- Une adresse est un objet, et une personne effacée ne laisse rien.
  CONSTRAINT "purchase_order_recipient_shape" CHECK (
    ("delivery_address" IS NULL OR jsonb_typeof("delivery_address") = 'object')
    AND ("recipient_erased_at" IS NULL
      OR num_nonnulls("recipient_name", "recipient_phone", "delivery_address") = 0)
  )
);

CREATE UNIQUE INDEX "purchase_order_order_id_supplier_id_version_key"
  ON "events"."purchase_order" ("order_id", "supplier_id", "version");
CREATE UNIQUE INDEX "purchase_order_number_version_key"
  ON "events"."purchase_order" ("number", "version");
CREATE UNIQUE INDEX "purchase_order_live_key"
  ON "events"."purchase_order" ("order_id", "supplier_id") WHERE "status" = 'issued';
CREATE INDEX "purchase_order_supplier_id_idx" ON "events"."purchase_order" ("supplier_id");

-- Un bon émis ne bouge plus : il se referme une fois, et la personne s'efface.
CREATE FUNCTION "events"."purchase_order_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Un bon de commande ne s''efface pas (bon %).', OLD."id";
  END IF;
  IF (NEW."id", NEW."order_id", NEW."supplier_id", NEW."number", NEW."version",
      NEW."content", NEW."issued_by", NEW."issued_at")
    IS DISTINCT FROM
     (OLD."id", OLD."order_id", OLD."supplier_id", OLD."number", OLD."version",
      OLD."content", OLD."issued_by", OLD."issued_at") THEN
    RAISE EXCEPTION 'Un bon de commande émis ne se modifie pas (bon %).', OLD."id";
  END IF;
  IF OLD."status" <> 'issued'
    AND (NEW."status", NEW."closed_by", NEW."closed_at")
      IS DISTINCT FROM (OLD."status", OLD."closed_by", OLD."closed_at") THEN
    RAISE EXCEPTION 'Un bon de commande refermé ne se rouvre pas (bon %).', OLD."id";
  END IF;
  IF (NEW."recipient_name", NEW."recipient_phone", NEW."delivery_address", NEW."recipient_erased_at")
      IS DISTINCT FROM
     (OLD."recipient_name", OLD."recipient_phone", OLD."delivery_address", OLD."recipient_erased_at")
    AND (NEW."recipient_erased_at" IS NULL OR OLD."recipient_erased_at" IS NOT NULL) THEN
    RAISE EXCEPTION 'La personne d''un bon de commande ne peut que s''effacer (bon %).', OLD."id";
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "purchase_order_guard"
  BEFORE UPDATE OR DELETE ON "events"."purchase_order"
  FOR EACH ROW EXECUTE FUNCTION "events"."purchase_order_guard"();
