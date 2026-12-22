-- L'ARRONDI DE LA FACTURE (BT-114) — décidé par Hugo le 2026-12-18
-- (documentation/comptabilite/facturation/plan-facture-carte-regroupee.md, § 8.12).
--
-- La TVA d'une facture se calcule une fois sur le total ; une facture qui
-- constate plusieurs paiements par carte, chacun avec sa TVA arrondie à part,
-- peut s'en écarter d'un centime ou deux. `invoice.rounding_cents` porte cet
-- écart, signé : reste à payer = TTC + arrondi − déjà payé.
--
-- 1. `rounding_cents` INTEGER NOT NULL DEFAULT 0 : toutes les pièces existantes
--    lisent 0, et un 0 ne change le sens d'aucune. Le déclencheur
--    `invoice_immutable` compare la ligne entière (`to_jsonb`) : il couvre la
--    colonne neuve sans être touché.
-- 2. `invoice_rounding_bounds` : |arrondi| ≤ 1 000 c (la même borne que
--    `MAX_INVOICE_ROUNDING_CENTS`) ; `invoice_rounding_only_prepaid` : un
--    arrondi non nul seulement sur une facture acquittée (`prepaid_cents`).
-- 3. `invoice_prepaid_bounds` (posée par 20261009000000_la_facture_carte,
--    déjà payé ≤ TTC) est REMPLACÉE par `invoice_prepaid_rounded_bounds`
--    (déjà payé ≤ TTC + arrondi). Elle s'élargit, elle ne se resserre pas :
--    à arrondi nul — toutes les lignes existantes — les deux disent la même
--    chose. La neuve est posée NOT VALID puis validée (un verrou qui laisse
--    lire et écrire), AVANT que l'ancienne ne tombe : la règle ne manque à
--    aucun instant.
--
-- ADDITIVE au sens du § 0 : aucune donnée réécrite, aucune colonne retirée ;
-- seule une contrainte est remplacée par une plus large, équivalente sur les
-- données présentes. Aucun droit accordé.
--
-- Retour arrière : `prisma/rollback/20261226110000_l_arrondi_de_la_facture.sql`.

SET lock_timeout = '5s';

-- 1. La colonne.
ALTER TABLE "public"."invoice" ADD COLUMN "rounding_cents" INTEGER NOT NULL DEFAULT 0;

-- 2. Ses bornes — vraies sur toutes les lignes, qui lisent 0.
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_rounding_bounds" CHECK (abs("rounding_cents") <= 1000),
    ADD CONSTRAINT "invoice_rounding_only_prepaid" CHECK (
        "rounding_cents" = 0 OR "prepaid_cents" IS NOT NULL
    );

-- 3. Le déjà payé borné par le TTC arrondi.
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_prepaid_rounded_bounds" CHECK (
        "prepaid_cents" IS NULL
        OR ("prepaid_cents" > 0 AND "prepaid_cents" <= "total_ttc_cents" + "rounding_cents")
    ) NOT VALID;

ALTER TABLE "public"."invoice" VALIDATE CONSTRAINT "invoice_prepaid_rounded_bounds";

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_prepaid_bounds";
