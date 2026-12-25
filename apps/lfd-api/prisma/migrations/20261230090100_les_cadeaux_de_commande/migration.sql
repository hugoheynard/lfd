-- LES CADEAUX DE COMMANDE
-- documentation/promotions/plan-cadeaux-de-commande.md, C2 à C4.
--
-- ADDITIVE : une table neuve, une colonne facultative sur `order_lines`. Toute
-- ligne existante la porte à NULL. Rien ne change à la passation tant qu'aucune
-- offre n'est ouverte.
--
-- Le cadeau d'une commande est une LIGNE à 0 €. Le compte d'une offre est le
-- nombre de commandes non annulées qui portent la sienne : aucune table ne le
-- recopie, aucun chemin d'annulation n'a à le savoir.
--
-- Pas de clé étrangère vers l'offre, l'opération ni l'article : des références.
--
-- Retour arrière : les lignes offertes resteraient sur leurs commandes, à 0 €,
-- sans marque. Fermer les offres d'abord ; puis DROP de la colonne et de la table.

CREATE TABLE "public"."order_gift_offers" (
    "id" TEXT NOT NULL,
    "item_sku" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "order_limit" INTEGER NOT NULL,
    "max_gifts" INTEGER,
    "audience" TEXT NOT NULL,
    "operation_key" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "paused_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_gift_offers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_gift_offers_rule_check" CHECK ("rule" IN ('per_item', 'per_order')),
    CONSTRAINT "order_gift_offers_order_limit_check" CHECK ("order_limit" > 0),
    -- Un CHECK nul passe : sans maximum, l'offre ne compte que ses commandes.
    CONSTRAINT "order_gift_offers_max_gifts_check" CHECK ("max_gifts" > 0),
    CONSTRAINT "order_gift_offers_audience_check" CHECK ("audience" IN ('pro', 'public', 'both')),
    CONSTRAINT "order_gift_offers_ends_after_start" CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at")
);

ALTER TABLE "public"."order_lines" ADD COLUMN "gift_offer_id" TEXT;

-- Une ligne offerte ne vaut rien, hors taxe comme taxe comprise.
ALTER TABLE "public"."order_lines" ADD CONSTRAINT "order_lines_gift_is_free" CHECK (
    "gift_offer_id" IS NULL
    OR (
        "unit_price_millicents" = 0
        AND "line_total_cents" = 0
        AND COALESCE("unit_price_ttc_cents", 0) = 0
        AND COALESCE("line_total_ttc_cents", 0) = 0
    )
);

-- Le compte des commandes engagées, lu sous le verrou de l'offre.
CREATE INDEX "order_lines_gift_offer_id_idx" ON "public"."order_lines"("gift_offer_id") WHERE "gift_offer_id" IS NOT NULL;
