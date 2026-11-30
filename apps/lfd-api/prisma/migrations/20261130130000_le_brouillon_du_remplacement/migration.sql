-- LE BROUILLON D'UN REMPLACEMENT — lot M3 du plan
-- documentation/comptabilite/facturation/plan-prix-du-remplacement.md, § 6.4,
-- § 6.5 et § 6.9 (points 5, 6, 7).
--
-- La saisie en cours d'« Un article remplacé », rangée au serveur et
-- partagée par l'équipe. Elle ne bloque rien : ni un autre rattrapage, ni la
-- clôture ; la facture ne la lit pas.
--
-- 1. La table : la commande (opaque, sans clé étrangère, comme la
--    proposition), le geste (`substitution`), la saisie (`jsonb`, un objet),
--    la version du bon remis de rang 1 au début de la saisie (≥ 1), la
--    révision (≥ 1, concurrence optimiste), qui l'a touchée en dernier et
--    quand, le statut (`open`, `proposed`, `abandoned`) et la proposition née
--    de lui — présente si et seulement si `proposed`.
-- 2. `accounting_adjustment_draft_open_unique` : un brouillon OUVERT par
--    commande et par geste (index unique partiel).
--
-- Jamais effacé : un brouillon finit `proposed` ou `abandoned`.
--
-- ADDITIVE : une table neuve ; aucune ligne existante n'est touchée.
--
-- Retour arrière : supprimer la table (les saisies en cours sont perdues,
-- aucune proposition n'en dépend).

SET lock_timeout = '5s';

CREATE TABLE "public"."accounting_adjustment_draft" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "gesture" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "note_content_version" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "updated_by_staff_id" TEXT NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "status" TEXT NOT NULL,
    "proposal_id" TEXT,

    CONSTRAINT "accounting_adjustment_draft_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounting_adjustment_draft_gesture_known"
        CHECK ("gesture" IN ('substitution')),
    CONSTRAINT "accounting_adjustment_draft_status_known"
        CHECK ("status" IN ('open', 'proposed', 'abandoned')),
    CONSTRAINT "accounting_adjustment_draft_payload_object"
        CHECK (jsonb_typeof("payload") = 'object'),
    CONSTRAINT "accounting_adjustment_draft_revision_positive" CHECK ("revision" >= 1),
    CONSTRAINT "accounting_adjustment_draft_note_version_positive"
        CHECK ("note_content_version" >= 1),
    -- Proposé : la proposition née de lui ; ouvert ou abandonné : aucune.
    CONSTRAINT "accounting_adjustment_draft_proposed_whole" CHECK (
        ("status" = 'proposed') = ("proposal_id" IS NOT NULL)
    )
);

CREATE INDEX "accounting_adjustment_draft_order_id_idx"
    ON "public"."accounting_adjustment_draft" ("order_id");

CREATE INDEX "accounting_adjustment_draft_proposal_id_idx"
    ON "public"."accounting_adjustment_draft" ("proposal_id");

CREATE UNIQUE INDEX "accounting_adjustment_draft_open_unique"
    ON "public"."accounting_adjustment_draft" ("order_id", "gesture")
    WHERE "status" = 'open';
