-- Les scans remplacés d'un mandat ACTIF (demandé par Hugo le 2026-12-30) : un
-- mandat activé sur le mauvais papier garde sa référence, on change sa pièce.
-- L'ancienne n'est pas détruite : elle est archivée ici, avec la date de
-- signature qu'elle portait, qui l'a remplacée, quand et pourquoi.
--
-- Additive : une table neuve, aucune ligne existante touchée. Retour arrière :
-- DROP TABLE, une fois les pièces listées relues dans le stockage.
CREATE TABLE "public"."payment_mandate_replaced_proof" (
    "id" TEXT NOT NULL,
    "mandate_id" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "signed_at" TIMESTAMPTZ(3) NOT NULL,
    "replaced_at" TIMESTAMPTZ(3) NOT NULL,
    "replaced_by_staff_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "payment_mandate_replaced_proof_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payment_mandate_replaced_proof_reason_said" CHECK (btrim("reason") <> '')
);

CREATE INDEX "payment_mandate_replaced_proof_mandate_id_idx"
    ON "public"."payment_mandate_replaced_proof"("mandate_id");

ALTER TABLE "public"."payment_mandate_replaced_proof"
    ADD CONSTRAINT "payment_mandate_replaced_proof_mandate_id_fkey"
    FOREIGN KEY ("mandate_id") REFERENCES "public"."payment_mandates"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
