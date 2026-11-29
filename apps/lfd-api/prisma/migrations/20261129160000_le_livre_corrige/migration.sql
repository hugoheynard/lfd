-- LE LIVRÉ CORRIGÉ — lot P6 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 33 révisé par le § 34.
--
-- `delivery_note_correction` : ce qui est vraiment parti d'une commande remise,
-- quand personne ne l'a saisi au départ. Écrite par les bons de livraison à la
-- validation d'une proposition, lue par les trois écrivains du bon, le solde et
-- la facture. Les ajustements d'argent ne sont pas recopiés : ils se relisent
-- sur la commande, comme pour une décision de départ.
--
-- Une seule correction VIVANTE par commande : l'index unique PARTIEL ci-dessous,
-- posé en SQL (le schéma Prisma ne le décrit pas). La refaire écrit une ligne
-- neuve qui nomme l'ancienne (`replaces_id`, unique), et l'ancienne ne reçoit
-- que `replaced_at` : l'application écrit l'UPDATE puis l'INSERT, pour que
-- l'index partiel ne voie jamais deux lignes vivantes.
--
-- La clé `replaces_id` est en NO ACTION, pas en RESTRICT : la purge d'une
-- commande de démonstration supprime ses corrections en une instruction, et
-- NO ACTION ne juge la clé qu'à la fin de l'instruction.
--
-- ADDITIVE : une table neuve, une clé étrangère vers `orders` (RESTRICT, comme
-- les bons). Aucune ligne existante ne change.
--
-- Retour arrière : supprimer la table, une fois ses lignes jugées sans valeur
-- (une correction validée a changé un solde : la garder est la règle).

CREATE TABLE "public"."delivery_note_correction" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "departing" JSONB NOT NULL,
    "reason_code" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "recorded_by_staff_id" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "proposal_id" TEXT NOT NULL,
    "replaces_id" TEXT,
    "replaced_at" TIMESTAMPTZ(3),

    CONSTRAINT "delivery_note_correction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "delivery_note_correction_departing_array"
        CHECK (jsonb_typeof("departing") = 'array' AND jsonb_array_length("departing") > 0),
    CONSTRAINT "delivery_note_correction_reason_code_known"
        CHECK ("reason_code" IN ('shortfall_not_declared', 'other')),
    CONSTRAINT "delivery_note_correction_reason_told"
        CHECK (btrim("reason") <> '' AND char_length("reason") <= 500),
    CONSTRAINT "delivery_note_correction_not_itself"
        CHECK ("replaces_id" IS DISTINCT FROM "id"),
    CONSTRAINT "delivery_note_correction_replaced_after_recorded"
        CHECK ("replaced_at" IS NULL OR "replaced_at" >= "recorded_at")
);

CREATE UNIQUE INDEX "delivery_note_correction_proposal_id_key"
    ON "public"."delivery_note_correction" ("proposal_id");

CREATE UNIQUE INDEX "delivery_note_correction_replaces_id_key"
    ON "public"."delivery_note_correction" ("replaces_id");

CREATE INDEX "delivery_note_correction_order_id_idx"
    ON "public"."delivery_note_correction" ("order_id");

CREATE UNIQUE INDEX "delivery_note_correction_live_unique"
    ON "public"."delivery_note_correction" ("order_id")
    WHERE "replaced_at" IS NULL;

ALTER TABLE "public"."delivery_note_correction"
    ADD CONSTRAINT "delivery_note_correction_order_id_fkey"
        FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "delivery_note_correction_replaces_id_fkey"
        FOREIGN KEY ("replaces_id") REFERENCES "public"."delivery_note_correction"("id")
        ON DELETE NO ACTION ON UPDATE CASCADE;
