-- LA VALIDATION À QUATRE YEUX, EN RÉGLAGE — documentation/comptabilite/
-- facturation/le-pointage-et-les-rattrapages.md (décidé par Hugo le 2026-12-14).
--
-- 1. `adjustment_four_eyes` : le réglage « Validation à quatre yeux », UNE
--    ligne (`id = 'four_eyes'`, CHECK). Table sœur de `order_pointage_hold`,
--    dont le CHECK `id = 'pointage'` interdit d'y ranger un second réglage.
--    POSÉE ALLUMÉE ICI : la migration reproduit l'état d'aujourd'hui (toute
--    correction d'argent attend une autre personne) ; c'est la comptabilité
--    qui l'éteint à l'écran, et ce geste est au journal (décidé par Hugo le
--    2026-12-14). Ligne absente : allumée, comme aujourd'hui.
--
-- 2. `accounting_adjustment.self_approval_ground` : pourquoi l'auteur a pu
--    valider sa propre proposition — `granted_right` (il tient le droit
--    propre) ou `four_eyes_off` (le réglage était éteint, il a appliqué).
--    NULL pour une validation par une autre personne, pour un geste immédiat,
--    et pour les validations par l'auteur écrites avant cette colonne.
--
-- ADDITIVE : une table neuve, une colonne nullable et un CHECK qui admet
-- toutes les lignes existantes (la colonne y est NULL). Aucun droit n'est
-- écrit. Le déclencheur d'ajout seul de la trace ne joue pas : `ADD COLUMN`
-- n'écrit aucune ligne.
--
-- Retour arrière : retirer le CHECK et la colonne de la trace, puis la table.

CREATE TABLE "public"."adjustment_four_eyes" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "changed_by_staff_id" TEXT,

    CONSTRAINT "adjustment_four_eyes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "adjustment_four_eyes_single_row" CHECK ("id" = 'four_eyes')
);

INSERT INTO "public"."adjustment_four_eyes" ("id", "enabled", "changed_at", "changed_by_staff_id")
VALUES ('four_eyes', true, now(), NULL);

ALTER TABLE "public"."accounting_adjustment"
    ADD COLUMN "self_approval_ground" TEXT,
    -- Un motif d'auto-validation n'existe que pour une validation par l'auteur.
    ADD CONSTRAINT "accounting_adjustment_self_approval_ground_known" CHECK (
        "self_approval_ground" IS NULL
        OR ("self_approval_ground" IN ('granted_right', 'four_eyes_off') AND "self_approved" IS TRUE)
    );
