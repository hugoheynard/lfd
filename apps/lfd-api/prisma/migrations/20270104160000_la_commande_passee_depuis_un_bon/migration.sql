-- La commande passée à l'atelier depuis un bon
-- (documentation/evenements/plan-bons-de-commande.md, § 5.3).
--
-- ADDITIVE : une table neuve et vide. Aucune clé étrangère ne sort de `events` : la
-- commande du commerce est un identifiant opaque.

CREATE TABLE "events"."supply_order" (
  "id"                TEXT PRIMARY KEY,
  "event_order_id"    TEXT NOT NULL,
  "supplier_id"       TEXT NOT NULL,
  "purchase_order_id" TEXT NOT NULL,
  "order_id"          TEXT NOT NULL,
  "placed_by"         TEXT NOT NULL,
  "placed_at"         TIMESTAMPTZ(6) NOT NULL,
  "released_by"       TEXT,
  "released_at"       TIMESTAMPTZ(6),
  CONSTRAINT "supply_order_event_order_id_fkey"
    FOREIGN KEY ("event_order_id") REFERENCES "events"."event_order" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supply_order_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "events"."supplier" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supply_order_purchase_order_id_fkey"
    FOREIGN KEY ("purchase_order_id") REFERENCES "events"."purchase_order" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "supply_order_order_present" CHECK (btrim("order_id") <> ''),
  CONSTRAINT "supply_order_released_pair" CHECK (num_nonnulls("released_by", "released_at") IN (0, 2))
);

CREATE UNIQUE INDEX "supply_order_order_id_key" ON "events"."supply_order" ("order_id");
-- Un seul lien en vigueur : la version 2 d'un bon ne fait pas produire deux fois.
CREATE UNIQUE INDEX "supply_order_live_key"
  ON "events"."supply_order" ("event_order_id", "supplier_id") WHERE "released_at" IS NULL;
CREATE INDEX "supply_order_event_order_id_supplier_id_idx"
  ON "events"."supply_order" ("event_order_id", "supplier_id");
CREATE INDEX "supply_order_supplier_id_idx" ON "events"."supply_order" ("supplier_id");
CREATE INDEX "supply_order_purchase_order_id_idx" ON "events"."supply_order" ("purchase_order_id");
