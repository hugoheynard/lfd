-- LA FACTURE DES ACHATS DE FOLIE EVENT — lot E5.6
-- documentation/folie-event/plan-e5.md, § 6.6, § 12.5 et § 12.6.
--
-- Une facture pour chaque commande payée, un avoir pour chaque remboursement
-- d'une commande facturée. La facture ne s'émet pas dans l'encaissement : un
-- abonné de Folie Event la demande à `invoicing`, dans sa propre transaction,
-- après le fait `folie_event_purchase.paid`.
--
-- - `invoice_issuing_application_known` admet `folie-event` : une pièce dit
--   l'application qui l'a vendue, et l'export comptable sépare ainsi les
--   ventes. La forme d'un identifiant d'application (`IssuingApplication`)
--   n'admet que minuscules, chiffres et tirets : `folie-event`, pas
--   `folie_event`. La contrainte est remplacée par une liste plus large, posée
--   `NOT VALID` puis validée : aucune ligne existante ne change.
-- - `selection.billing` : l'adresse de facturation que l'acheteur donne avant
--   de payer (exigée dès qu'un tarif est payant), raison sociale et SIREN
--   facultatifs. Nulle sur toutes les sélections existantes.
-- - `purchase_invoice` : la facture d'une commande, une au plus, ni modifiée
--   ni supprimée. `invoice_id` désigne une pièce d'`invoicing` sans clé (autre
--   bloc).
-- - `purchase_invoice_refusal` : « Factures à reprendre » — la commande dont
--   l'émission a été refusée, ses refus nommés, ses essais. Elle se reprend
--   (mise à jour), elle ne se supprime pas ; `resolved_at` quand la facture
--   est enfin émise.
-- - `purchase_credit_note` : l'avoir d'une décision de remboursement, un au
--   plus par décision, ni modifié ni supprimé.
--
-- ⚠️ Additive : des tables neuves, une colonne nullable, une liste élargie.
-- Au retour arrière, une API d'avant ignore les tables et la colonne ; la
-- liste élargie ne gêne pas l'émission du commerce. Une pièce `folie-event`
-- déjà émise empêcherait de remettre l'ancienne liste : ne pas la resserrer.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_issuing_application_known";
ALTER TABLE "public"."invoice"
    ADD CONSTRAINT "invoice_issuing_application_known"
    CHECK ("issuing_application" IN ('lafoliecoffee', 'folie-event')) NOT VALID;
ALTER TABLE "public"."invoice" VALIDATE CONSTRAINT "invoice_issuing_application_known";

ALTER TABLE "folie_event"."selection" ADD COLUMN "billing" JSONB;
ALTER TABLE "folie_event"."selection"
    ADD CONSTRAINT "selection_billing_object"
    CHECK ("billing" IS NULL OR jsonb_typeof("billing") = 'object');

CREATE TABLE "folie_event"."purchase_invoice" (
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_invoice_pkey" PRIMARY KEY ("purchase_id")
);

CREATE UNIQUE INDEX "purchase_invoice_invoice_id_key" ON "folie_event"."purchase_invoice"("invoice_id");
CREATE INDEX "purchase_invoice_legal_entity_id_event_id_idx" ON "folie_event"."purchase_invoice"("legal_entity_id", "event_id");

ALTER TABLE "folie_event"."purchase_invoice" ADD CONSTRAINT "purchase_invoice_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "folie_event"."purchase_invoice_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.% ne se modifie ni ne se supprime : une pièce émise reste.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER "purchase_invoice_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."purchase_invoice"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."purchase_invoice_kept"();

CREATE TABLE "folie_event"."purchase_invoice_refusal" (
    "purchase_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "reasons" TEXT[] NOT NULL,
    "attempts" INTEGER NOT NULL,
    "refused_at" TIMESTAMPTZ(3) NOT NULL,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "purchase_invoice_refusal_pkey" PRIMARY KEY ("purchase_id"),
    CONSTRAINT "purchase_invoice_refusal_named" CHECK (cardinality("reasons") > 0),
    CONSTRAINT "purchase_invoice_refusal_attempts" CHECK ("attempts" >= 1)
);

CREATE INDEX "purchase_invoice_refusal_legal_entity_id_event_id_idx" ON "folie_event"."purchase_invoice_refusal"("legal_entity_id", "event_id");

ALTER TABLE "folie_event"."purchase_invoice_refusal" ADD CONSTRAINT "purchase_invoice_refusal_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION "folie_event"."purchase_invoice_refusal_kept"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'folie_event.purchase_invoice_refusal ne se supprime pas : un refus reste, la facture émise le résout.';
END;
$$;

CREATE TRIGGER "purchase_invoice_refusal_kept"
  BEFORE DELETE ON "folie_event"."purchase_invoice_refusal"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."purchase_invoice_refusal_kept"();

CREATE TABLE "folie_event"."purchase_credit_note" (
    "credit_note_id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "refund_decision_id" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "issued_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_credit_note_pkey" PRIMARY KEY ("credit_note_id")
);

CREATE UNIQUE INDEX "purchase_credit_note_refund_decision_id_key" ON "folie_event"."purchase_credit_note"("refund_decision_id");
CREATE INDEX "purchase_credit_note_purchase_id_idx" ON "folie_event"."purchase_credit_note"("purchase_id");

ALTER TABLE "folie_event"."purchase_credit_note" ADD CONSTRAINT "purchase_credit_note_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "folie_event"."purchase"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "folie_event"."purchase_credit_note" ADD CONSTRAINT "purchase_credit_note_refund_decision_id_fkey" FOREIGN KEY ("refund_decision_id") REFERENCES "folie_event"."refund_decision"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE TRIGGER "purchase_credit_note_kept"
  BEFORE UPDATE OR DELETE ON "folie_event"."purchase_credit_note"
  FOR EACH ROW EXECUTE FUNCTION "folie_event"."purchase_invoice_kept"();
