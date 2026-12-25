-- LE CADEAU, À PART DE CE QUE LE CLIENT PAIE
-- documentation/promotions/plan-une-seule-bouteille.md, U1 et U6.
--
-- ADDITIVE : une table neuve et une colonne facultative sur `delivery_note_line`.
-- Aucune donnée n'est déplacée : le cadeau d'une commande déjà écrite reste dans
-- `order_lines`, marqué `gift_offer_id`. Tant que la passation y écrit, cette table
-- reste vide et rien ne change.
--
-- Une ligne au plus par commande : la clé est la commande. L'article offert peut
-- être aussi un article payé, d'où une table à part de `order_lines`, où un article
-- n'apparaît qu'une fois. Un calcul d'argent ne la lit pas, donc ne peut pas le
-- facturer.
--
-- Pas de clé étrangère vers l'offre ni l'article : des références.
--
-- Retour arrière : sans danger tant que la table est vide. Ensuite, un cadeau écrit
-- ici ne serait plus préparé ; les montants resteraient justes.

-- `orders` est la table la plus écrite de la base : le déploiement échoue en 5 s et
-- se relance, plutôt que de faire attendre les passations.
SET lock_timeout = '5s';

CREATE TABLE "public"."order_gifts" (
    "order_id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "product_name_snapshot" TEXT NOT NULL,
    "vat_rate" DECIMAL(5,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "allergens" JSONB,
    "product_id" TEXT,
    "category_id" TEXT,
    "made_to_order" BOOLEAN,
    "value_millicents" INTEGER,
    "value_ttc_cents" INTEGER,

    CONSTRAINT "order_gifts_pkey" PRIMARY KEY ("order_id"),
    CONSTRAINT "order_gifts_quantity_check" CHECK ("quantity" > 0),
    -- Un CHECK nul passe : une valeur inconnue reste inconnue. Une valeur nulle en
    -- euros ferait refuser la facture, qui exige un brut au-dessus du net.
    CONSTRAINT "order_gifts_value_millicents_check" CHECK ("value_millicents" > 0),
    CONSTRAINT "order_gifts_value_ttc_cents_check" CHECK ("value_ttc_cents" > 0)
);

-- Le compte des commandes engagées, lu sous le verrou de l'offre.
CREATE INDEX "order_gifts_offer_id_idx" ON "public"."order_gifts"("offer_id");
-- L'usage d'une référence de vente.
CREATE INDEX "order_gifts_sku_idx" ON "public"."order_gifts"("sku");

ALTER TABLE "public"."order_gifts" ADD CONSTRAINT "order_gifts_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Le journal des commandes, comme pour `order_lines` : une révision qui ne change
-- que le cadeau change aussi la liste.
CREATE TRIGGER "order_gifts_order_change_insert"
  AFTER INSERT ON "public"."order_gifts"
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."record_order_change"();
CREATE TRIGGER "order_gifts_order_change_update"
  AFTER UPDATE ON "public"."order_gifts"
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."record_order_change"();
CREATE TRIGGER "order_gifts_order_change_delete"
  AFTER DELETE ON "public"."order_gifts"
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION "public"."record_order_change"();

-- `NULL` : écrite avant la colonne, on ne sait pas. Ni « payée », ni « offerte ».
ALTER TABLE "public"."delivery_note_line" ADD COLUMN "gift" BOOLEAN;

RESET lock_timeout;
