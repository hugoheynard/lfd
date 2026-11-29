-- LE POINTAGE DES COMMANDES — lots P2 et P9 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md,
-- § 27 (P2, P9) corrigé par le § 28.
--
-- 1. `order_pointage` : « vue par untel, tel jour, avec cette note ». EN
--    AJOUT : pointer écrit une ligne ; dépointer pose `retracted_*` UNE fois
--    (à la main, ou tombé tout seul sur un rattrapage ou un solde corrigé) ;
--    repointer écrit une nouvelle ligne. Le déclencheur refuse tout le reste,
--    et toute suppression. Un seul pointage vivant par commande : l'index
--    unique PARTIEL ci-dessous, posé en SQL (le schéma Prisma ne le décrit pas,
--    et `prisma migrate diff` ne le propose pas au retrait).
--
-- 2. `order_pointage_hold` : le réglage « Le pointage retient la facture »,
--    UNE ligne (`id = 'pointage'`, CHECK). Ligne absente ou éteinte : rien
--    n'est retenu. POSÉE ALLUMÉE ICI, à l'instant où la migration
--    s'applique (Hugo a décidé que le pointage bloque, § 16) : seuls les bons
--    soldés à partir de ce jour de Paris sont tenus d'être pointés. La
--    comptabilité l'éteint sans déploiement si l'équipe ne suit pas.
--
-- ADDITIVE : deux tables neuves, sans clé étrangère (la commande est un
-- identifiant opaque, comme `accounting_adjustment.order_id`). Aucune table
-- existante ne change.
--
-- Retour arrière : supprimer le déclencheur, sa fonction, puis les deux
-- tables. Éteindre le réglage suffit à ne plus rien retenir.

CREATE TABLE "public"."order_pointage" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "order_reference" TEXT NOT NULL,
    "pointed_at" TIMESTAMPTZ(3) NOT NULL,
    "pointed_by_staff_id" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "intent_key" TEXT NOT NULL,
    "retracted_at" TIMESTAMPTZ(3),
    "retracted_by_staff_id" TEXT,
    "retraction_cause" TEXT,

    CONSTRAINT "order_pointage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_pointage_retraction_cause_known"
        CHECK ("retraction_cause" IN ('staff', 'adjusted', 'settlement_corrected')),
    -- Un pointage retiré dit pourquoi ; un pointage vivant n'a ni cause ni auteur de retrait.
    CONSTRAINT "order_pointage_retraction_whole" CHECK (
        ("retracted_at" IS NULL AND "retraction_cause" IS NULL AND "retracted_by_staff_id" IS NULL)
        OR ("retracted_at" IS NOT NULL AND "retraction_cause" IS NOT NULL)
    ),
    -- Dépointé à la main : par quelqu'un. Tombé tout seul : par personne.
    CONSTRAINT "order_pointage_retraction_author" CHECK (
        "retraction_cause" IS NULL
        OR ("retraction_cause" = 'staff') = ("retracted_by_staff_id" IS NOT NULL)
    ),
    CONSTRAINT "order_pointage_retracted_after_pointed"
        CHECK ("retracted_at" IS NULL OR "retracted_at" >= "pointed_at"),
    CONSTRAINT "order_pointage_note_bounded" CHECK (char_length("note") <= 500)
);

CREATE INDEX "order_pointage_order_id_idx" ON "public"."order_pointage" ("order_id");

CREATE UNIQUE INDEX "order_pointage_live_unique"
    ON "public"."order_pointage" ("order_id")
    WHERE "retracted_at" IS NULL;

CREATE FUNCTION "public"."order_pointage_append_only"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'order_pointage_append_only: le pointage % ne s''efface pas', OLD."id";
    END IF;
    IF OLD."retracted_at" IS NOT NULL
        OR NEW."retracted_at" IS NULL
        OR NEW."id" IS DISTINCT FROM OLD."id"
        OR NEW."order_id" IS DISTINCT FROM OLD."order_id"
        OR NEW."order_reference" IS DISTINCT FROM OLD."order_reference"
        OR NEW."pointed_at" IS DISTINCT FROM OLD."pointed_at"
        OR NEW."pointed_by_staff_id" IS DISTINCT FROM OLD."pointed_by_staff_id"
        OR NEW."note" IS DISTINCT FROM OLD."note"
        OR NEW."intent_key" IS DISTINCT FROM OLD."intent_key" THEN
        RAISE EXCEPTION 'order_pointage_append_only: le pointage % ne se modifie pas, il se retire une fois', OLD."id";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "order_pointage_append_only"
    BEFORE UPDATE OR DELETE ON "public"."order_pointage"
    FOR EACH ROW EXECUTE FUNCTION "public"."order_pointage_append_only"();

CREATE TABLE "public"."order_pointage_hold" (
    "id" TEXT NOT NULL,
    "holds" BOOLEAN NOT NULL,
    "enabled_from" TIMESTAMPTZ(3) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by_staff_id" TEXT,

    CONSTRAINT "order_pointage_hold_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_pointage_hold_single_row" CHECK ("id" = 'pointage')
);

INSERT INTO "public"."order_pointage_hold" ("id", "holds", "enabled_from", "updated_at", "updated_by_staff_id")
VALUES ('pointage', true, now(), now(), NULL);
