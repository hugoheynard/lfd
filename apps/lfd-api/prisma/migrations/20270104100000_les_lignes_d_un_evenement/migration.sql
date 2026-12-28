-- Les lignes d'une commande d'événement, leurs fournisseurs, et le client sans
-- compte (documentation/evenements/plan-bons-de-commande.md, § 3).
--
-- ADDITIVE : trois tables neuves et vides, et une colonne à défaut constant sur
-- `event_order`. Aucune ligne existante n'est réécrite ; le code d'avant ne lit
-- ni n'écrit rien de tout cela. Aucune clé étrangère ne sort de `events` : le
-- compte maison et le SKU sont des identifiants opaques.
--
-- ⚠️ Un CHECK qui vaut NULL passe : chaque branche dit `IS NOT NULL` avant de
-- lire une colonne qui peut manquer.

ALTER TABLE "events"."event_order" ADD COLUMN "lines_revision" INTEGER NOT NULL DEFAULT 0;

-- Une donnée personnelle : la ligne s'efface pour de bon.
CREATE TABLE "events"."event_contact" (
  "event_id"   TEXT PRIMARY KEY,
  "name"       TEXT NOT NULL,
  "phone"      TEXT,
  "email"      TEXT,
  "updated_by" TEXT NOT NULL,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "event_contact_event_id_fkey"
    FOREIGN KEY ("event_id") REFERENCES "events"."event" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "event_contact_name_present" CHECK (btrim("name") <> ''),
  CONSTRAINT "event_contact_no_blank"
    CHECK (("phone" IS NULL OR btrim("phone") <> '') AND ("email" IS NULL OR btrim("email") <> ''))
);

CREATE TABLE "events"."supplier" (
  "id"            TEXT PRIMARY KEY,
  "name"          TEXT NOT NULL,
  "kind"          TEXT NOT NULL,
  "company_id"    TEXT,
  "company_name"  TEXT,
  "buyer_user_id" TEXT,
  "buyer_name"    TEXT,
  "created_by"    TEXT NOT NULL,
  "created_at"    TIMESTAMPTZ(6) NOT NULL,
  "updated_by"    TEXT NOT NULL,
  "updated_at"    TIMESTAMPTZ(6) NOT NULL,
  "archived_at"   TIMESTAMPTZ(6),
  CONSTRAINT "supplier_name_present" CHECK (btrim("name") <> ''),
  CONSTRAINT "supplier_kind_known" CHECK ("kind" IN ('workshop', 'external')),
  -- Le compte entier ou rien, et pour l'atelier seulement.
  CONSTRAINT "supplier_account_shape" CHECK (
    num_nonnulls("company_id", "company_name", "buyer_user_id", "buyer_name") = 0
    OR
    ("kind" = 'workshop'
      AND num_nonnulls("company_id", "company_name", "buyer_user_id", "buyer_name") = 4)
  )
);

-- Archivés compris : un nom retiré ne se reprend pas, il se rétablit.
CREATE UNIQUE INDEX "supplier_name_key" ON "events"."supplier" (lower(btrim("name")));
-- Un seul atelier en vigueur : « Commander » n'a qu'un destinataire.
CREATE UNIQUE INDEX "supplier_live_workshop_key"
  ON "events"."supplier" ("kind") WHERE "kind" = 'workshop' AND "archived_at" IS NULL;

CREATE TABLE "events"."event_line" (
  "id"          TEXT PRIMARY KEY,
  "order_id"    TEXT NOT NULL,
  "position"    INTEGER NOT NULL,
  "section"     TEXT,
  "label"       TEXT NOT NULL,
  "sku"         TEXT,
  "sale_unit"   TEXT,
  "quantity"    INTEGER NOT NULL,
  "unit"        TEXT,
  "note"        TEXT,
  "incomplete"  BOOLEAN NOT NULL,
  "supplier_id" TEXT,
  "updated_by"  TEXT NOT NULL,
  "updated_at"  TIMESTAMPTZ(6) NOT NULL,
  "archived_at" TIMESTAMPTZ(6),
  CONSTRAINT "event_line_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "events"."event_order" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "event_line_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "events"."supplier" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "event_line_label_present" CHECK (btrim("label") <> ''),
  CONSTRAINT "event_line_quantity_positive" CHECK ("quantity" > 0),
  -- Un produit du catalogue porte son unité de vente et un fournisseur ; une
  -- ligne libre porte son propre mot.
  CONSTRAINT "event_line_article_shape" CHECK (
    ("sku" IS NULL AND "sale_unit" IS NULL AND "unit" IS NOT NULL AND btrim("unit") <> '')
    OR
    ("sku" IS NOT NULL
      AND btrim("sku") <> ''
      AND "sale_unit" IS NOT NULL
      AND "sale_unit" IN ('piece', 'weight')
      AND "unit" IS NULL
      AND "supplier_id" IS NOT NULL)
  )
);

CREATE INDEX "event_line_order_id_idx" ON "events"."event_line" ("order_id");
CREATE INDEX "event_line_supplier_id_idx" ON "events"."event_line" ("supplier_id");
