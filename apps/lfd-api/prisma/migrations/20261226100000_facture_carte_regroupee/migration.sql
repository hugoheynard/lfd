-- LA FACTURE REGROUPÉE D'UN PRO QUI PAIE PAR CARTE — lot G1 de
-- documentation/comptabilite/facturation/plan-facture-carte-regroupee.md
-- (§ 3.1, § 8.3).
--
-- ADDITIVE : deux tables neuves, aucune ligne semée, aucun droit accordé.
--
-- 1. `payer_card_invoicing` : le réglage « Facture des paiements par carte »
--    d'un payeur chez une entité — `per_order` (une facture par commande) ou
--    `per_period` (une facture regroupée par période de son mode). Son propre
--    historique, APPEND-ONLY comme `payer_collection_means` : un segment prend
--    effet à une clôture du payeur, s'annule avant sa prise d'effet, ne
--    s'efface jamais. Le motif est obligatoire. AUCUNE ligne = `per_order` :
--    aucune donnée existante ne change de sens.
-- 2. `card_grouped_invoice_outcome` : l'issue de la facture regroupée d'un
--    payeur pour UNE clôture — émise, vide ou signalée. Distincte de
--    `invoice_monthly_outcome`, qui reste intouchée. Aucun code ne l'écrit
--    encore.
--
-- Retour arrière : `prisma/rollback/20261226100000_facture_carte_regroupee.sql`.

SET lock_timeout = '5s';

-- 1. Le réglage du payeur.
CREATE TABLE "public"."payer_card_invoicing" (
    "id"                    TEXT           NOT NULL,
    "legal_entity_id"       TEXT           NOT NULL,
    "payer_company_id"      TEXT           NOT NULL,
    "effective_from"        TIMESTAMPTZ(3) NOT NULL,
    "grouping"              TEXT           NOT NULL,
    "reason"                TEXT           NOT NULL,
    "cancelled_at"          TIMESTAMPTZ(3),
    "cancelled_by_staff_id" TEXT,
    "created_at"            TIMESTAMPTZ(3) NOT NULL,
    "created_by_staff_id"   TEXT           NOT NULL,
    CONSTRAINT "payer_card_invoicing_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payer_card_invoicing_grouping"
        CHECK ("grouping" IN ('per_order', 'per_period')),
    CONSTRAINT "payer_card_invoicing_reason"
        CHECK (length(btrim("reason")) > 0),
    CONSTRAINT "payer_card_invoicing_cancellation"
        CHECK (("cancelled_at" IS NULL) = ("cancelled_by_staff_id" IS NULL))
);

-- `legal_entity_id` et `payer_company_id` sont OPAQUES : aucune clé étrangère
-- ne vise la société émettrice (bloc `legal-entities`), ni le payeur.
CREATE INDEX "payer_card_invoicing_entity_payer_effective_from_idx"
    ON "public"."payer_card_invoicing" ("legal_entity_id", "payer_company_id", "effective_from");

-- Deux segments VIVANTS ne prennent pas effet au même instant : la course
-- entre deux gestes simultanés se tranche en base.
CREATE UNIQUE INDEX "payer_card_invoicing_live_effective_from_key"
    ON "public"."payer_card_invoicing" ("legal_entity_id", "payer_company_id", "effective_from")
    WHERE "cancelled_at" IS NULL;

CREATE FUNCTION "public"."payer_card_invoicing_append_only"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'payer_card_invoicing_append_only: un réglage de payeur ne s''efface pas (%), il s''annule', OLD."id";
    END IF;
    IF OLD."cancelled_at" IS NOT NULL
        OR NEW."cancelled_at" IS NULL
        OR NEW."id" IS DISTINCT FROM OLD."id"
        OR NEW."legal_entity_id" IS DISTINCT FROM OLD."legal_entity_id"
        OR NEW."payer_company_id" IS DISTINCT FROM OLD."payer_company_id"
        OR NEW."effective_from" IS DISTINCT FROM OLD."effective_from"
        OR NEW."grouping" IS DISTINCT FROM OLD."grouping"
        OR NEW."reason" IS DISTINCT FROM OLD."reason"
        OR NEW."created_at" IS DISTINCT FROM OLD."created_at"
        OR NEW."created_by_staff_id" IS DISTINCT FROM OLD."created_by_staff_id" THEN
        RAISE EXCEPTION 'payer_card_invoicing_append_only: le segment % ne se modifie pas, seule son annulation se pose, une fois', OLD."id";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "payer_card_invoicing_append_only"
    BEFORE UPDATE OR DELETE ON "public"."payer_card_invoicing"
    FOR EACH ROW EXECUTE FUNCTION "public"."payer_card_invoicing_append_only"();

-- 2. L'issue de la facture regroupée, par payeur et par clôture.
CREATE TABLE "public"."card_grouped_invoice_outcome" (
    "legal_entity_id"  TEXT           NOT NULL,
    "payer_company_id" TEXT           NOT NULL,
    "period_closes_at" TIMESTAMPTZ(3) NOT NULL,
    "outcome"          TEXT           NOT NULL,
    "invoice_id"       TEXT,
    "message"          TEXT,
    "recorded_at"      TIMESTAMPTZ(3) NOT NULL,
    "updated_at"       TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "card_grouped_invoice_outcome_pkey"
        PRIMARY KEY ("legal_entity_id", "payer_company_id", "period_closes_at"),
    CONSTRAINT "card_grouped_invoice_outcome_kind"
        CHECK ("outcome" IN ('issued', 'empty', 'blocked')),
    -- Émise ⇔ sa facture ; signalée ⇔ son refus en clair ; vide : ni l'un ni l'autre.
    CONSTRAINT "card_grouped_invoice_outcome_shape" CHECK (
        ("outcome" = 'issued') = ("invoice_id" IS NOT NULL)
        AND ("outcome" = 'blocked') = ("message" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "card_grouped_invoice_outcome_invoice_id_key"
    ON "public"."card_grouped_invoice_outcome"("invoice_id");

ALTER TABLE "public"."card_grouped_invoice_outcome"
    ADD CONSTRAINT "card_grouped_invoice_outcome_invoice_id_fkey"
    FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- Une issue `issued` est définitive : ni supprimée, ni rendue vide ou signalée.
CREATE FUNCTION "public"."card_grouped_invoice_outcome_final"() RETURNS trigger AS $$
BEGIN
    IF OLD."outcome" = 'issued' THEN
        RAISE EXCEPTION 'card_grouped_invoice_outcome_final: la facture regroupée du payeur % à la clôture % est émise, elle ne se défait pas', OLD."payer_company_id", OLD."period_closes_at";
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "card_grouped_invoice_outcome_final"
    BEFORE UPDATE OR DELETE ON "public"."card_grouped_invoice_outcome"
    FOR EACH ROW EXECUTE FUNCTION "public"."card_grouped_invoice_outcome_final"();
