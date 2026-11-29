-- LA PROPOSITION DE RATTRAPAGE ET LA TRACE QUI NOMME LE VALIDATEUR — lot V2
-- du plan documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 26, § 29 (« V2 — la surcouche de validation ») corrigé par le § 30.
--
-- 1. `accounting_adjustment_proposal` : un rattrapage d'argent proposé par une
--    personne, qui n'a lieu chez son propriétaire qu'à la validation d'une
--    autre. Ses transitions sont écrites par l'agrégat, chacune conditionnée
--    sur l'état de départ. Une seule proposition VIVANTE par commande : l'index
--    unique PARTIEL ci-dessous, posé en SQL (le schéma Prisma ne le décrit
--    pas, et `prisma migrate diff` ne le propose pas au retrait).
--
-- 2. `accounting_adjustment` gagne `proposal_id`, `approved_by_staff_id` et
--    `self_approved`, nuls pour les gestes immédiats (retrait, arrêt) et tenus
--    ensemble par un CHECK. `staff_user_id` reste l'AUTEUR du geste. Un geste
--    validé n'a qu'une trace (index unique sur `proposal_id`).
--
-- 3. Les CHECK des gestes et des motifs de la trace s'élargissent au geste
--    `observed_cancellation` et à ses motifs — sa cause : `not_delivered_by_us`,
--    `customer_absent`, `duplicate`. Une annulation constatée ne se trace que
--    validée (CHECK `accounting_adjustment_observed_validated`).
--
-- ADDITIVE : une table neuve sans clé étrangère (la commande et la trace sont
-- des identifiants opaques, comme `order_pointage.order_id`) ; trois colonnes
-- nullables ; deux CHECK qui admettent tout ce qu'ils admettaient. Aucune ligne
-- existante ne change. Le déclencheur d'ajout seul de la trace ne joue pas :
-- `ADD COLUMN` n'écrit aucune ligne. Une seule transaction : les contraintes ne
-- sont jamais absentes.
--
-- Retour arrière : supprimer la table ; retirer les trois CHECK neufs, l'index
-- et les trois colonnes de la trace ; remettre les deux CHECK à leur liste
-- d'avant, une fois les lignes `observed_cancellation` absentes (la trace est
-- en ajout seulement : un retour arrière avec des annulations validées refuse).

CREATE TABLE "public"."accounting_adjustment_proposal" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "order_reference" TEXT NOT NULL,
    "gesture" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "seen" JSONB NOT NULL,
    "reason_code" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "proposed_by_staff_id" TEXT NOT NULL,
    "proposed_at" TIMESTAMPTZ(3) NOT NULL,
    "intent_key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "executing_by_staff_id" TEXT,
    "executing_since" TIMESTAMPTZ(3),
    "decided_by_staff_id" TEXT,
    "decided_at" TIMESTAMPTZ(3),
    "decision_note" TEXT,
    "failure_message" TEXT,
    "adjustment_id" TEXT,

    CONSTRAINT "accounting_adjustment_proposal_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounting_adjustment_proposal_gesture_known"
        CHECK ("gesture" IN ('observed_cancellation')),
    CONSTRAINT "accounting_adjustment_proposal_status_known"
        CHECK ("status" IN ('pending', 'executing', 'approved', 'rejected', 'withdrawn', 'failed')),
    -- Chaque geste a SA liste de motifs : celle de l'annulation constatée est sa cause.
    CONSTRAINT "accounting_adjustment_proposal_reason_code_known" CHECK (
        "gesture" = 'observed_cancellation'
        AND "reason_code" IN ('not_delivered_by_us', 'customer_absent', 'duplicate')
    ),
    CONSTRAINT "accounting_adjustment_proposal_reason_bounded" CHECK (char_length("reason") <= 400),
    CONSTRAINT "accounting_adjustment_proposal_payload_object" CHECK (
        jsonb_typeof("payload") = 'object' AND jsonb_typeof("seen") = 'object'
    ),
    -- Une validation en cours dit qui valide et depuis quand ; hors de `executing`, rien.
    CONSTRAINT "accounting_adjustment_proposal_executing_whole" CHECK (
        CASE WHEN "status" = 'executing'
             THEN "executing_by_staff_id" IS NOT NULL AND "executing_since" IS NOT NULL
             ELSE "executing_by_staff_id" IS NULL AND "executing_since" IS NULL
        END
    ),
    -- Une proposition décidée porte son auteur et son instant ; une vivante, ni l'un ni l'autre.
    CONSTRAINT "accounting_adjustment_proposal_decided_whole" CHECK (
        CASE WHEN "status" IN ('approved', 'rejected', 'withdrawn', 'failed')
             THEN "decided_by_staff_id" IS NOT NULL AND "decided_at" IS NOT NULL
             ELSE "decided_by_staff_id" IS NULL AND "decided_at" IS NULL
        END
    ),
    -- Un refus porte sa note.
    CONSTRAINT "accounting_adjustment_proposal_rejection_noted" CHECK (
        "status" <> 'rejected'
        OR ("decision_note" IS NOT NULL AND btrim("decision_note") <> '')
    ),
    -- Un échec porte le refus du propriétaire.
    CONSTRAINT "accounting_adjustment_proposal_failure_told" CHECK (
        "status" <> 'failed'
        OR ("failure_message" IS NOT NULL AND btrim("failure_message") <> '')
    ),
    -- Une validée porte sa trace ; une autre n'en a pas.
    CONSTRAINT "accounting_adjustment_proposal_approved_traced" CHECK (
        ("status" = 'approved') = ("adjustment_id" IS NOT NULL)
    ),
    CONSTRAINT "accounting_adjustment_proposal_decided_after_proposed"
        CHECK ("decided_at" IS NULL OR "decided_at" >= "proposed_at")
);

CREATE UNIQUE INDEX "accounting_adjustment_proposal_author_intent_key"
    ON "public"."accounting_adjustment_proposal" ("proposed_by_staff_id", "intent_key");

CREATE INDEX "accounting_adjustment_proposal_order_id_idx"
    ON "public"."accounting_adjustment_proposal" ("order_id");

CREATE INDEX "accounting_adjustment_proposal_status_proposed_at_idx"
    ON "public"."accounting_adjustment_proposal" ("status", "proposed_at");

CREATE UNIQUE INDEX "accounting_adjustment_proposal_live_unique"
    ON "public"."accounting_adjustment_proposal" ("order_id")
    WHERE "status" IN ('pending', 'executing');

ALTER TABLE "public"."accounting_adjustment"
    ADD COLUMN "proposal_id" TEXT,
    ADD COLUMN "approved_by_staff_id" TEXT,
    ADD COLUMN "self_approved" BOOLEAN,
    -- Un geste validé dit sa proposition, son validateur et s'il était son auteur ; un geste immédiat, rien.
    ADD CONSTRAINT "accounting_adjustment_approval_whole" CHECK (
        ("proposal_id" IS NULL AND "approved_by_staff_id" IS NULL AND "self_approved" IS NULL)
        OR ("proposal_id" IS NOT NULL AND "approved_by_staff_id" IS NOT NULL AND "self_approved" IS NOT NULL)
    ),
    -- Un validateur qui n'est pas l'auteur n'est pas une validation par l'auteur, et l'inverse.
    ADD CONSTRAINT "accounting_adjustment_self_approval_true" CHECK (
        "self_approved" IS NULL
        OR "self_approved" = ("approved_by_staff_id" = "staff_user_id")
    ),
    ADD CONSTRAINT "accounting_adjustment_observed_validated" CHECK (
        "gesture" <> 'observed_cancellation' OR "proposal_id" IS NOT NULL
    ),
    DROP CONSTRAINT "accounting_adjustment_gesture_known",
    ADD CONSTRAINT "accounting_adjustment_gesture_known" CHECK ("gesture" IN (
        'handover_recorded',
        'stop_handed_over',
        'stop_already_handed_over',
        'stop_brought_back',
        'stop_order_cancelled',
        'observed_cancellation'
    )),
    DROP CONSTRAINT "accounting_adjustment_reason_code_known",
    ADD CONSTRAINT "accounting_adjustment_reason_code_known" CHECK ("reason_code" IN (
        'scan_missed',
        'driver_offline',
        'handed_without_counter',
        'other',
        'not_delivered_by_us',
        'customer_absent',
        'duplicate'
    ));

CREATE UNIQUE INDEX "accounting_adjustment_proposal_id_key"
    ON "public"."accounting_adjustment" ("proposal_id");
