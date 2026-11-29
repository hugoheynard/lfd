-- LA SORTE D'UNE REMISE DE PANIER — lot P7b du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 36, B2.
--
-- `order_discounts.kind` : `promotion` (toute remise écrite jusqu'ici, et
-- toute remise de passation ou de révision) ou `ceiling` (la remise qui
-- ramène le complément d'un remplacement au prix de l'article remplacé).
-- Sans elle, une remise sans promotion se lirait « reprise d'avant L9 » et se
-- fondrait dans la remise client de la facture.
--
-- 1. La colonne, `promotion` par défaut : chaque ligne existante est une
--    remise de promotion, ou une remise reprise qui en tient lieu.
-- 2. `order_discounts_kind_known` : la liste fermée.
-- 3. `order_discounts_ceiling_without_promotion` : un plafond n'a pas de
--    promotion — sa trace est le remplacement, pas une offre.
--
-- ADDITIVE : la colonne a une valeur constante par défaut (aucune réécriture
-- de la table), et les deux CHECK admettent toute ligne existante, qui vaut
-- `promotion`. Valeurs irréversibles une fois un plafond écrit.
--
-- Retour arrière : retirer les deux CHECK et la colonne, une fois aucune ligne
-- `ceiling` en base (un complément facturé garde sa remise : la garder est la
-- règle).

SET lock_timeout = '5s';

ALTER TABLE "public"."order_discounts"
    ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'promotion',
    ADD CONSTRAINT "order_discounts_kind_known"
        CHECK ("kind" IN ('promotion', 'ceiling')),
    ADD CONSTRAINT "order_discounts_ceiling_without_promotion"
        CHECK ("kind" <> 'ceiling' OR "promotion_id" IS NULL);
