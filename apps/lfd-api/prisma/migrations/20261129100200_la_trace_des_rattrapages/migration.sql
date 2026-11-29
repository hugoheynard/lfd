-- LA TRACE DES RATTRAPAGES — lot P3 du plan
-- documentation/comptabilite/facturation/plan-pointage-avant-facture.md, § 20
-- (« Où il vit ») et § 21 (le nom).
--
-- Une ligne par geste de rattrapage fait par la comptabilité : la commande,
-- le geste, le motif (son code et sa phrase), l'auteur, l'instant
-- d'enregistrement et la clé d'intention. Le taux de commandes sans
-- rattrapage (P10) se compte sur elle, sans charger de commande.
--
-- APPEND-ONLY : un rattrapage fait ne se défait ni ne se réattribue
-- (déclencheur ci-dessous). Un geste = une intention = une ligne (index
-- unique sur l'auteur et sa clé).
--
-- ADDITIVE : une table neuve, sans clé étrangère (la commande est un
-- identifiant opaque, comme `counter_opening_attestations.company_id`).
-- Les gestes admis (`handover_recorded` pour P3) s'élargissent par une
-- migration à chaque lot qui en ajoute un.
--
-- Retour arrière : supprimer le déclencheur, sa fonction, puis la table.

CREATE TABLE "public"."accounting_adjustment" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "gesture" TEXT NOT NULL,
    "reason_code" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "staff_user_id" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "intent_key" TEXT NOT NULL,

    CONSTRAINT "accounting_adjustment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounting_adjustment_gesture_known" CHECK ("gesture" IN ('handover_recorded')),
    CONSTRAINT "accounting_adjustment_reason_code_known"
        CHECK ("reason_code" IN ('scan_missed', 'driver_offline', 'handed_without_counter', 'other')),
    CONSTRAINT "accounting_adjustment_reason_not_blank" CHECK (btrim("reason") <> '')
);

CREATE UNIQUE INDEX "accounting_adjustment_staff_user_id_intent_key_key"
    ON "public"."accounting_adjustment" ("staff_user_id", "intent_key");

CREATE INDEX "accounting_adjustment_order_id_idx"
    ON "public"."accounting_adjustment" ("order_id");

CREATE INDEX "accounting_adjustment_recorded_at_idx"
    ON "public"."accounting_adjustment" ("recorded_at");

CREATE FUNCTION "public"."accounting_adjustment_append_only"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'accounting_adjustment_append_only: le rattrapage % ne se modifie ni ne s''efface', OLD."id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "accounting_adjustment_append_only"
    BEFORE UPDATE OR DELETE ON "public"."accounting_adjustment"
    FOR EACH ROW EXECUTE FUNCTION "public"."accounting_adjustment_append_only"();
