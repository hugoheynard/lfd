-- « CE CLIENT PEUT DEMANDER UNE FACTURE À PART » — LE RÉGLAGE D'UN PAYEUR
-- (documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md,
-- § 4.5).
--
-- ADDITIVE : une table neuve, vide. Aucune colonne existante touchée, aucun
-- droit accordé à un rôle. Un code qui ne la connaît pas l'ignore.
--
-- Une ligne par société réglée ; pas de ligne = fermé. La valeur se lit sur le
-- PAYEUR que la passation retient : ouverte sur un principal, elle vaut pour
-- les sites qu'il paie, et la ligne d'un site payé par son principal ne se lit
-- pas. L'agrégat refuse de l'ouvrir sur un tel site ; un CHECK ne lit pas
-- `company_follows`. Refermer garde la ligne et sa trace : rien ne se supprime.
-- `recorded_by_staff_id` est un identifiant de fiche staff sans clé étrangère,
-- comme les autres traces ; inscrit au registre RGPD.
--
-- Retour arrière : `prisma/rollback/20261230181000_le_choix_d_une_facture_a_part.sql`.
SET lock_timeout = '5s';

CREATE TABLE "public"."company_separate_invoice_choice" (
    "company_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "recorded_by_staff_id" TEXT NOT NULL,
    "recorded_by_name" TEXT NOT NULL DEFAULT '',
    "recorded_by_role" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "company_separate_invoice_choice_pkey" PRIMARY KEY ("company_id")
);

ALTER TABLE "public"."company_separate_invoice_choice"
  ADD CONSTRAINT "company_separate_invoice_choice_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
