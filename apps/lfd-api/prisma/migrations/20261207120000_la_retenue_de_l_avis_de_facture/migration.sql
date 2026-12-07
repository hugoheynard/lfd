-- LA RETENUE DE L'E-MAIL « VOTRE FACTURE » HORS DU MODE AUTOMATIQUE
--
-- Retour arrière : `DROP TABLE "public"."invoice_notice_hold";` — l'ancien
-- binaire ne la lit pas, et une facture retenue non envoyée se renvoie alors
-- par « Renvoyer » sur sa fiche.
--
-- Quand l'émission automatique est coupée, émettre et envoyer sont deux
-- gestes (plan-page-procedure-de-prelevement.md, § 14) : la comptabilité
-- écrit une retenue dans la transaction de la facture, et l'abonné de
-- `invoice.issued` n'envoie rien tant que `sent_at` est nul. « Envoyer aux
-- clients » pose `send_requested_*` ; `sent_at` est posé dans la transaction
-- qui écrit les demandes d'e-mail.
--
-- Pas de clé étrangère vers `invoice` : la pièce appartient au bloc de la
-- facture, la retenue n'en garde que l'identifiant opaque.
--
-- ADDITIVE : une table neuve et son index partiel.

SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS "public"."invoice_notice_hold" (
  "invoice_id"        TEXT        NOT NULL,
  "legal_entity_id"   TEXT        NOT NULL,
  "period_closes_at"  TIMESTAMPTZ(3) NOT NULL,
  "held_at"           TIMESTAMPTZ(3) NOT NULL,
  "send_requested_at" TIMESTAMPTZ(3),
  "send_requested_by" TEXT,
  "sent_at"           TIMESTAMPTZ(3),
  CONSTRAINT "invoice_notice_hold_pkey" PRIMARY KEY ("invoice_id"),
  CONSTRAINT "invoice_notice_hold_request_shape"
    CHECK (("send_requested_at" IS NULL) = ("send_requested_by" IS NULL))
);

-- Ce que « Envoyer aux clients » prend et ce que l'écran compte : les
-- retenues non envoyées d'une clôture.
CREATE INDEX IF NOT EXISTS "invoice_notice_hold_unsent_idx"
  ON "public"."invoice_notice_hold" ("legal_entity_id", "period_closes_at")
  WHERE "sent_at" IS NULL;
