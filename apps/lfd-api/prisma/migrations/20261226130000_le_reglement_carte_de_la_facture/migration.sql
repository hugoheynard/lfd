-- LE RÈGLEMENT D'UNE FACTURE PAR CARTE, ET LA FACTURE CARTE À PAYER
-- (documentation/comptabilite/facturation/plan-facture-payee-par-lien.md, § 4, § 9, lot I1).
--
-- Une facture au moyen carte (UNTDID 4461, code 48) n'était qu'acquittée :
-- émise avec son « déjà payé » (BT-113). Elle peut désormais être À PAYER,
-- par un lien de paiement : sans déjà payé, et alors avec une échéance.
-- Le bloc `invoicing` range lui-même le paiement par carte qui la règle.
--
-- ADDITIVE : une table neuve, un CHECK neuf qui ne refuse aucune ligne
-- existante (toutes les factures 48 portent un déjà payé), aucune donnée
-- réécrite, aucun droit accordé.
--
-- 1. La vérification : une facture 48 sans déjà payé ni échéance arrête la
--    migration — rien n'est appliqué.
-- 2. `invoice_card_to_pay_has_due_on` : 48 sans déjà payé ⇒ échéance non
--    nulle. Posée NOT VALID ici, validée par
--    `20261226130010_la_validation_de_la_facture_carte_a_payer` (un dossier à
--    part : Prisma joue un dossier en une transaction, et le parcours ne doit
--    pas garder le verrou exclusif de l'`ADD CONSTRAINT`). Elle s'applique dès
--    ici aux lignes écrites ou modifiées.
-- 3. `invoice_card_settlement` : une facture, un règlement par carte.
--    `card_payment_id` est l'identifiant OPAQUE de `payment.card_payment`,
--    sans clé étrangère (aucune clé ne sort du bloc `payment` ni n'y entre).
--    Seul `refunded_cents` change (l'issue d'un remboursement) ; rien ne
--    s'efface (déclencheur `invoice_card_settlement_guard`).
--
-- Retour arrière : `prisma/rollback/20261226130000_le_reglement_carte_de_la_facture.sql`.

SET lock_timeout = '5s';

-- 1. La vérification.
DO $$
DECLARE
    torn TEXT;
BEGIN
    SELECT string_agg("number", ', ' ORDER BY "number") INTO torn
      FROM "public"."invoice"
     WHERE ("payment_means" ->> 'code') = '48'
       AND "prepaid_cents" IS NULL
       AND "due_on" IS NULL;
    IF torn IS NOT NULL THEN
        RAISE EXCEPTION 'le_reglement_carte_de_la_facture: facture(s) % — au moyen carte, sans déjà payé ni échéance ; à regarder avant de redéployer ; rien n''est appliqué', torn;
    END IF;
END;
$$;

-- 2. La facture carte à payer porte son échéance.
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_card_to_pay_has_due_on" CHECK (
        ("payment_means" ->> 'code') IS DISTINCT FROM '48'
        OR "prepaid_cents" IS NOT NULL
        OR "due_on" IS NOT NULL
    ) NOT VALID;

-- 3. Le règlement par carte.
CREATE TABLE "public"."invoice_card_settlement" (
    "invoice_id"      TEXT NOT NULL,
    "card_payment_id" TEXT NOT NULL,
    "amount_cents"    INTEGER NOT NULL,
    "refunded_cents"  INTEGER NOT NULL DEFAULT 0,
    "settled_at"      TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_card_settlement_pkey" PRIMARY KEY ("invoice_id"),
    CONSTRAINT "invoice_card_settlement_invoice_id_fkey" FOREIGN KEY ("invoice_id")
        REFERENCES "public"."invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "invoice_card_settlement_amount_positive" CHECK ("amount_cents" > 0),
    CONSTRAINT "invoice_card_settlement_refunded_bounds" CHECK (
        "refunded_cents" >= 0 AND "refunded_cents" <= "amount_cents"
    )
);

CREATE UNIQUE INDEX "invoice_card_settlement_card_payment_id_key"
    ON "public"."invoice_card_settlement"("card_payment_id");

CREATE INDEX "invoice_card_settlement_settled_at_idx"
    ON "public"."invoice_card_settlement"("settled_at");

CREATE FUNCTION "public"."invoice_card_settlement_guard"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'invoice_card_settlement_guard: le règlement par carte de la facture % ne s''efface pas', OLD."invoice_id";
    END IF;
    IF NEW."invoice_id" IS DISTINCT FROM OLD."invoice_id"
       OR NEW."card_payment_id" IS DISTINCT FROM OLD."card_payment_id"
       OR NEW."amount_cents" IS DISTINCT FROM OLD."amount_cents"
       OR NEW."settled_at" IS DISTINCT FROM OLD."settled_at" THEN
        RAISE EXCEPTION 'invoice_card_settlement_guard: le règlement par carte de la facture % ne change que de son remboursé', OLD."invoice_id";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "invoice_card_settlement_guard"
    BEFORE UPDATE OR DELETE ON "public"."invoice_card_settlement"
    FOR EACH ROW EXECUTE FUNCTION "public"."invoice_card_settlement_guard"();
