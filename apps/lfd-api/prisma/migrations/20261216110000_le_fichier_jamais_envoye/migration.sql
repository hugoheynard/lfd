-- LE FICHIER JAMAIS ENVOYÉ
-- (`documentation/comptabilite/prelevement/plan-procedure-simplifiee.md`, § 2.4)
--
-- Un lot dit envoyé dont le fichier n'est jamais parti finit comme un lot
-- rejeté par la banque : terminal, ses commandes de nouveau à prélever. Il lui
-- faut sa propre origine : écrire que la banque a rejeté serait faux.
--
-- Ce que la migration fait aux lignes EXISTANTES : rien n'est réécrit.
-- 1. Une colonne nullable neuve, nulle partout. NULL se lit `bank`.
-- 2. Deux CHECK, vrais sur toute ligne existante (colonne nulle).
-- 3. `collection_batch_transition` est REMPLACÉE : le même corps, qui fige en
--    plus l'origine d'un lot terminé.
--
-- Retour arrière (migration EN AVANT) : remettre l'ancien corps de
-- `collection_batch_transition` (`20261024070100`), retirer les deux CHECK puis
-- la colonne. Après le premier `never_sent`, la retirer effacerait pourquoi le
-- lot est mort : ne pas le faire.

SET lock_timeout = '5s';

ALTER TABLE "public"."collection_batch"
    ADD COLUMN "rejection_origin" TEXT;

ALTER TABLE "public"."collection_batch"
    ADD CONSTRAINT "collection_batch_rejection_origin_known" CHECK (
        "rejection_origin" IS NULL OR "rejection_origin" IN ('bank', 'never_sent')
    );

ALTER TABLE "public"."collection_batch"
    ADD CONSTRAINT "collection_batch_rejection_origin_is_rejected" CHECK (
        "rejection_origin" IS NULL OR "status" = 'rejected_by_bank'
    );

CREATE OR REPLACE FUNCTION "public"."collection_batch_transition"() RETURNS trigger AS $$
BEGIN
    IF OLD."status" = 'rejected_by_bank' AND (
        NEW."status" IS DISTINCT FROM OLD."status"
        OR NEW."rejected_at" IS DISTINCT FROM OLD."rejected_at"
        OR NEW."rejected_by_staff_id" IS DISTINCT FROM OLD."rejected_by_staff_id"
        OR NEW."rejection_reason" IS DISTINCT FROM OLD."rejection_reason"
        OR NEW."rejection_origin" IS DISTINCT FROM OLD."rejection_origin"
        OR NEW."deposited_at" IS DISTINCT FROM OLD."deposited_at"
        OR NEW."deposited_by_staff_id" IS DISTINCT FROM OLD."deposited_by_staff_id"
    ) THEN
        RAISE EXCEPTION 'collection_batch_transition: le lot % est rejeté par la banque, cet état est définitif', OLD."id";
    END IF;
    IF NEW."status" = 'rejected_by_bank' AND OLD."status" <> 'rejected_by_bank'
        AND OLD."status" <> 'deposited' THEN
        RAISE EXCEPTION 'collection_batch_transition: le lot % est %, seul un lot déposé peut être rejeté par la banque', OLD."id", OLD."status";
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
