-- LE PUBLIC DES PROMOTIONS D'UNE FICHE DU COMPTOIR —
-- documentation/promotions/plan-fiche-comptoir-et-promotions.md (§ 7).
--
-- 1. `counter_fiche_promotion_policy` : le réglage « une fiche sans compte,
--    au comptoir, reçoit les promotions des… » — UNE ligne
--    (`id = 'counter_fiche'`, CHECK), l'agrégat
--    `CounterFichePromotionPolicy`. `registered` (le défaut, ce qui se passe
--    aujourd'hui), `guest` ou `none`. POSÉE À `registered` ICI : rien ne
--    change tant que l'équipe ne choisit pas. `revision` compte les
--    changements : c'est la clé du fait `promotion.counter_fiche_audience_changed`.
--
-- 2. `orders.promotion_buyer_kind` : le public des promotions d'une commande
--    (`guest` | `registered` | `unknown`), figé à la saisie d'une fiche par
--    l'équipe. NULL pour toutes les autres et pour toutes celles d'avant :
--    elles se lisent avec `buyer_kind`, rien ne change pour le passé.
--
-- ADDITIVE : une table neuve, une colonne nullable sans défaut (aucune
-- réécriture de `orders`) et un CHECK qui admet NULL — toutes les lignes
-- existantes y satisfont. Aucun droit n'est écrit : le réglage s'écrit sous
-- `b2b_pricing:write`, la ressource des promotions.
--
-- ─── Retour arrière ─────────────────────────────────────────────────────────
--
-- Sans perte SEULEMENT tant qu'aucune commande n'a été saisie sous un réglage
-- autre qu'« inscrits » : après, retirer la colonne ferait rechiffrer ces
-- commandes en `registered` à leur prochaine révision (une remise retirée
-- reviendrait). Le retour arrière refuse donc tant qu'une ligne porte `guest`
-- ou `unknown` :
--
--   DO $$
--   BEGIN
--     IF EXISTS (SELECT 1 FROM "public"."orders"
--                 WHERE "promotion_buyer_kind" IN ('guest', 'unknown')) THEN
--       RAISE EXCEPTION 'Des commandes portent un public de promotions autre que « inscrits » : retirer la colonne les ferait rechiffrer en inscrits. Ne pas revenir en arrière.';
--     END IF;
--   END $$;
--   ALTER TABLE "public"."orders" DROP CONSTRAINT "orders_promotion_buyer_kind_check";
--   ALTER TABLE "public"."orders" DROP COLUMN "promotion_buyer_kind";
--   DROP TABLE "public"."counter_fiche_promotion_policy";

SET lock_timeout = '5s';

CREATE TABLE "public"."counter_fiche_promotion_policy" (
    "id" TEXT NOT NULL,
    "counter_fiche_promotion_audience" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "changed_by_staff_id" TEXT,

    CONSTRAINT "counter_fiche_promotion_policy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "counter_fiche_promotion_policy_single_row" CHECK ("id" = 'counter_fiche'),
    CONSTRAINT "counter_fiche_promotion_policy_audience_known"
      CHECK ("counter_fiche_promotion_audience" IN ('registered', 'guest', 'none')),
    CONSTRAINT "counter_fiche_promotion_policy_revision_positive" CHECK ("revision" >= 0)
);

INSERT INTO "public"."counter_fiche_promotion_policy"
    ("id", "counter_fiche_promotion_audience", "revision", "changed_at", "changed_by_staff_id")
VALUES ('counter_fiche', 'registered', 0, now(), NULL);

ALTER TABLE "public"."orders"
  ADD COLUMN "promotion_buyer_kind" TEXT,
  ADD CONSTRAINT "orders_promotion_buyer_kind_check"
    CHECK ("promotion_buyer_kind" IS NULL
           OR "promotion_buyer_kind" IN ('guest', 'registered', 'unknown'));
