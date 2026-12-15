-- LE SOCLE DU STOCK DE LA FOLIE SHOP — lot S1 du plan
-- documentation/folie-shop/plan-stock.md, § 2, § 5.1–5.3 et § 9.2.
--
-- Additive : trois valeurs d'enum et sept tables neuves dans le schéma
-- `folie_shop`. Rien d'existant n'est lu, modifié ni resserré.
--
-- Les trois ressources de droit du stock. 🔴 AUCUN droit accordé ici
-- (`lint:no-role-grants-in-migrations`) : rien n'est écrit dans
-- `staff_role_definitions` ni `staff_permission_overrides`. Geste de mise en
-- service : l'admin accorde `folie_shop_stock`, `folie_shop_purchasing` et
-- `folie_shop_stock_value` à l'écran (`/admin/staff-roles`). Les valeurs
-- d'enum ne sont employées par rien dans cette migration : Postgres refuse
-- seulement de s'en servir dans la transaction qui les ajoute.
--
-- La clé du solde est `(emplacement, adresse, article, lot)` : `item_ref`
-- opaque (le SKU de la déclinaison), `lot_ref` qui vaut 'NONE' par défaut
-- plutôt qu'une colonne nullable, pour que l'unicité reste simple. C'est une
-- clé qui ne se change plus après le premier merge (§ 13).
--
-- Les CHECK font refuser à la base ce que le domaine refuse, même quand deux
-- gestes se croisent : un physique jamais négatif, jamais moins que le
-- réservé ; une valeur jamais négative ; un mouvement dont le signe suit sa
-- raison. Le registre est en ajout seul : un déclencheur refuse UPDATE et
-- DELETE (un TRUNCATE de la base jetable des e2e ne le déclenche pas).
--
-- Deux unicités PARTIELLES, que Prisma ne sait pas décrire (admises dans
-- `schema-drift-admitted.json`) : un seul transit, un seul en-ligne actif par
-- entrepôt.
--
-- ⚠️ Retour arrière : les tables et les valeurs restent en place ; l'ancien
-- code ne les lit pas.

ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_shop_stock';
ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_shop_purchasing';
ALTER TYPE "public"."StaffResource" ADD VALUE IF NOT EXISTS 'folie_shop_stock_value';

-- CreateEnum
CREATE TYPE "folie_shop"."stock_unit" AS ENUM ('piece', 'gram', 'millilitre');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_location_kind" AS ENUM ('warehouse', 'shop', 'online', 'quarantine', 'transit');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_status" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "folie_shop"."stock_movement_reason" AS ENUM ('receipt', 'receipt_damaged', 'bin_move', 'allocate', 'transfer_out', 'transfer_in', 'count_adjust', 'write_off', 'shop_sales', 'sale', 'customer_return', 'return_damaged', 'revaluation', 'supplier_return', 'kit_assembly');

-- CreateTable
CREATE TABLE "folie_shop"."stock_item" (
    "item_ref" TEXT NOT NULL,
    "unit" "folie_shop"."stock_unit" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_item_pkey" PRIMARY KEY ("item_ref"),
    CONSTRAINT "stock_item_ref_filled" CHECK (length("item_ref") > 0)
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_location" (
    "id" TEXT NOT NULL,
    "kind" "folie_shop"."stock_location_kind" NOT NULL,
    "name" TEXT NOT NULL,
    "hosted_in_id" TEXT,
    "status" "folie_shop"."stock_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "stock_location_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_location_name_filled" CHECK (length(btrim("name")) > 0),
    CONSTRAINT "stock_location_hosted_by_kind" CHECK (
        ("kind" IN ('online', 'quarantine')) = ("hosted_in_id" IS NOT NULL)
    ),
    CONSTRAINT "stock_location_not_self_hosted" CHECK ("hosted_in_id" IS DISTINCT FROM "id")
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_bin" (
    "id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "founding" BOOLEAN NOT NULL DEFAULT false,
    "status" "folie_shop"."stock_status" NOT NULL DEFAULT 'active',

    CONSTRAINT "stock_bin_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_bin_code_normalized" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
    CONSTRAINT "stock_bin_founding_active" CHECK (NOT "founding" OR "status" = 'active')
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_movement" (
    "id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "lot_ref" TEXT NOT NULL DEFAULT 'NONE',
    "delta" INTEGER NOT NULL,
    "value_millicents" BIGINT NOT NULL,
    "reason" "folie_shop"."stock_movement_reason" NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "actor_type" TEXT NOT NULL,
    "actor_id" TEXT,

    CONSTRAINT "stock_movement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "stock_movement_lot_filled" CHECK (length("lot_ref") > 0),
    -- La valeur suit le signe de la quantité ; seule une revalorisation a un
    -- delta nul, et elle porte alors une valeur non nulle.
    CONSTRAINT "stock_movement_value_signed" CHECK (
        ("delta" > 0 AND "value_millicents" >= 0)
        OR ("delta" < 0 AND "value_millicents" <= 0)
        OR ("delta" = 0 AND "reason" = 'revaluation' AND "value_millicents" <> 0)
    ),
    -- Le signe par raison (§ 5.3). `transfer_out` et `transfer_in` n'y sont
    -- pas : chacun écrit une jambe à l'origine (ou à la destination) et une
    -- au transit, de signes opposés.
    CONSTRAINT "stock_movement_reason_signed" CHECK (
        ("reason" IN ('receipt', 'receipt_damaged', 'customer_return', 'return_damaged') AND "delta" > 0)
        OR ("reason" IN ('write_off', 'shop_sales', 'sale', 'supplier_return') AND "delta" < 0)
        OR ("reason" = 'revaluation' AND "delta" = 0)
        OR ("reason" IN ('bin_move', 'allocate', 'count_adjust', 'kit_assembly', 'transfer_out', 'transfer_in') AND "delta" <> 0)
    )
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_level" (
    "location_id" TEXT NOT NULL,
    "bin_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "lot_ref" TEXT NOT NULL DEFAULT 'NONE',
    "on_hand" INTEGER NOT NULL,

    CONSTRAINT "stock_level_pkey" PRIMARY KEY ("location_id","bin_id","item_ref","lot_ref"),
    CONSTRAINT "stock_level_on_hand_not_negative" CHECK ("on_hand" >= 0)
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_allocation" (
    "location_id" TEXT NOT NULL,
    "item_ref" TEXT NOT NULL,
    "lot_ref" TEXT NOT NULL DEFAULT 'NONE',
    "on_hand" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "web_safety" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "stock_allocation_pkey" PRIMARY KEY ("location_id","item_ref","lot_ref"),
    CONSTRAINT "stock_allocation_balanced" CHECK (
        "reserved" >= 0 AND "on_hand" >= "reserved" AND "web_safety" >= 0
    )
);

-- CreateTable
CREATE TABLE "folie_shop"."stock_value" (
    "item_ref" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "value_millicents" BIGINT NOT NULL,
    "last_average_millicents" BIGINT,

    CONSTRAINT "stock_value_pkey" PRIMARY KEY ("item_ref"),
    CONSTRAINT "stock_value_not_negative" CHECK (
        "quantity" >= 0 AND "value_millicents" >= 0
        AND COALESCE("last_average_millicents", 0) >= 0
    ),
    -- La dernière pièce emporte toute la valeur restante : sans pièce, pas de valeur.
    CONSTRAINT "stock_value_empty_is_worthless" CHECK ("quantity" > 0 OR "value_millicents" = 0)
);

-- CreateIndex
CREATE INDEX "stock_location_hosted_in_id_idx" ON "folie_shop"."stock_location"("hosted_in_id");

-- Un seul transit par société (§ 5.1), archivé ou non : il ne s'archive pas.
CREATE UNIQUE INDEX "stock_location_single_transit" ON "folie_shop"."stock_location"("kind") WHERE "kind" = 'transit';

-- Un seul en-ligne actif par entrepôt (§ 13).
CREATE UNIQUE INDEX "stock_location_single_online" ON "folie_shop"."stock_location"("hosted_in_id") WHERE "kind" = 'online' AND "status" = 'active';

-- CreateIndex
CREATE UNIQUE INDEX "stock_bin_location_id_code_key" ON "folie_shop"."stock_bin"("location_id", "code");

-- CreateIndex
CREATE INDEX "stock_movement_item_ref_lot_ref_idx" ON "folie_shop"."stock_movement"("item_ref", "lot_ref");

-- CreateIndex
CREATE INDEX "stock_movement_location_id_item_ref_idx" ON "folie_shop"."stock_movement"("location_id", "item_ref");

-- CreateIndex
CREATE INDEX "stock_movement_source_type_source_id_idx" ON "folie_shop"."stock_movement"("source_type", "source_id");

-- CreateIndex
CREATE INDEX "stock_movement_occurred_at_idx" ON "folie_shop"."stock_movement"("occurred_at");

-- CreateIndex
CREATE INDEX "stock_level_bin_id_idx" ON "folie_shop"."stock_level"("bin_id");

-- CreateIndex
CREATE INDEX "stock_level_item_ref_lot_ref_idx" ON "folie_shop"."stock_level"("item_ref", "lot_ref");

-- CreateIndex
CREATE INDEX "stock_allocation_item_ref_lot_ref_idx" ON "folie_shop"."stock_allocation"("item_ref", "lot_ref");

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_location" ADD CONSTRAINT "stock_location_hosted_in_id_fkey" FOREIGN KEY ("hosted_in_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folie_shop"."stock_bin" ADD CONSTRAINT "stock_bin_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "folie_shop"."stock_location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Le registre ne se met jamais à jour et ne se supprime pas (§ 5.3, règle 2) :
-- une erreur se corrige par un mouvement inverse.
CREATE FUNCTION "folie_shop"."stock_movement_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_shop.stock_movement est un registre en ajout seul : corrigez par un mouvement inverse, jamais en réécrivant le passé.';
END;
$$;

CREATE TRIGGER "stock_movement_append_only"
  BEFORE UPDATE OR DELETE ON "folie_shop"."stock_movement"
  FOR EACH ROW EXECUTE FUNCTION "folie_shop"."stock_movement_append_only"();
