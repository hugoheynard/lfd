-- LES SOCIÉTÉS DES COMPTES DE CARTE — lot E4.0
-- documentation/folie-event/plan-e4.md, § 6, § 8 et § 13 (points 6 et 9).
--
-- ADDITIVE : une table neuve dans le schéma `payment` et le refus du DELETE.
-- Aucune ligne existante réécrite, aucun droit accordé à un rôle.
--
-- Une ligne dit « ce compte encaisse pour cette société ». Le registre du
-- code (`src/platform/config/card-accounts.ts`) ne connaît pas les sociétés,
-- et l'identifiant d'une société dépend de la base : le lien est une donnée,
-- posée par un geste du back-office (`payment_accounts`), jamais par une
-- migration.
--
-- - La clé est la PAIRE : un compte sert plusieurs sociétés (`lfc-stripe`
--   encaisse déjà pour plus d'une), une société a plusieurs comptes.
-- - `legal_entity_id` est opaque, sans clé étrangère : la société vit dans
--   `legal_entities`, l'autre bloc.
-- - `account` est tenu par la même liste que `card_payment_account_known` :
--   un compte neuf élargit les deux (plan-e4.md, § 8).
-- - Aucun DELETE, aucune mise à jour : on ne détache pas (§ 13, point 9). Une
--   erreur se corrige à la main, par le geste écrit dans le runbook le jour
--   où il arrive.
--
-- RETOUR ARRIÈRE (avant le premier rattachement) :
--   DROP TABLE "payment"."card_account_entity";
--   DROP FUNCTION "payment"."card_account_entity_frozen"();
-- Après : à ne pas faire, les rattachements sont des décisions de l'équipe.

-- CreateTable
CREATE TABLE "payment"."card_account_entity" (
    "account" TEXT NOT NULL,
    "legal_entity_id" TEXT NOT NULL,
    "linked_by" TEXT NOT NULL,
    "linked_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "card_account_entity_pkey" PRIMARY KEY ("account", "legal_entity_id"),
    CONSTRAINT "card_account_entity_account_known" CHECK ("account" IN ('lfc-stripe')),
    CONSTRAINT "card_account_entity_entity_present" CHECK (length(btrim("legal_entity_id")) > 0),
    CONSTRAINT "card_account_entity_author_present" CHECK (length(btrim("linked_by")) > 0)
);

-- « Les comptes de cette société » : la lecture des moyens de paiement.
CREATE INDEX "card_account_entity_legal_entity_id_idx"
    ON "payment"."card_account_entity"("legal_entity_id");

-- ─────────────────────────────────────────────────────────────────────────────
-- UN RATTACHEMENT NE BOUGE PLUS : ni mise à jour, ni effacement
-- ─────────────────────────────────────────────────────────────────────────────
-- Un `TRUNCATE` (déclencheur de ligne) n'est pas couvert, et c'est voulu :
-- `ctx.reset()` des e2e tronque.

CREATE FUNCTION "payment"."card_account_entity_frozen"() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'payment.card_account_entity (%, %) : un rattachement ne se modifie ni ne s''efface — on ne détache pas un compte d''une société.',
        OLD."account", OLD."legal_entity_id";
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "card_account_entity_no_update"
    BEFORE UPDATE ON "payment"."card_account_entity"
    FOR EACH ROW EXECUTE FUNCTION "payment"."card_account_entity_frozen"();

CREATE TRIGGER "card_account_entity_no_delete"
    BEFORE DELETE ON "payment"."card_account_entity"
    FOR EACH ROW EXECUTE FUNCTION "payment"."card_account_entity_frozen"();
