-- L'ÉTAT DE LA CONVERSION DES PIÈCES V1 — lot K1 du plan
-- documentation/comptabilite/facturation/plan-conversion-au-back-office.md, § 4.
--
-- ADDITIVE : une table neuve, d'une seule ligne, que le bloc `invoicing`
-- écrit : l'interrupteur (`opened_until`, `opened_by`) et le dernier essai à
-- sec (`dry_run_*`). Aucune clé étrangère : `opened_by` est l'identifiant
-- opaque d'une fiche staff (registre RGPD). Ni la table `invoice` ni
-- `invoice_immutable` ne changent.
--
-- La conversion se lance désormais depuis une route du back-office
-- (`legacy-v1/conversion/`) : le commentaire « seul l'outil » de
-- `20261203160000_la_conversion_des_pieces_v1` ne se modifie pas (checksum) ;
-- la doc d'état le dit.
--
-- Retour arrière : `DROP TABLE "public"."invoice_v1_conversion_run";` — la
-- table ne porte que l'état d'un geste unique, rien d'opposable.

SET lock_timeout = '5s';

CREATE TABLE "public"."invoice_v1_conversion_run" (
    "id"                  TEXT NOT NULL DEFAULT 'v1',
    "opened_until"        TIMESTAMPTZ(3),
    "opened_by"           TEXT,
    "dry_run_at"          TIMESTAMPTZ(3),
    "dry_run_report"      JSONB,
    "dry_run_clean"       BOOLEAN NOT NULL DEFAULT false,
    "dry_run_pieces"      INTEGER,
    "dry_run_duration_ms" INTEGER,

    CONSTRAINT "invoice_v1_conversion_run_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "invoice_v1_conversion_run_single" CHECK ("id" = 'v1'),
    -- Un essai se lit d'un tenant : son instant, son rapport, son compte, sa durée.
    CONSTRAINT "invoice_v1_conversion_run_dry_run_whole" CHECK (
        ("dry_run_at" IS NULL AND "dry_run_report" IS NULL AND "dry_run_pieces" IS NULL
            AND "dry_run_duration_ms" IS NULL AND NOT "dry_run_clean")
        OR ("dry_run_at" IS NOT NULL AND "dry_run_report" IS NOT NULL
            AND "dry_run_pieces" >= 0 AND "dry_run_duration_ms" >= 0)
    ),
    CONSTRAINT "invoice_v1_conversion_run_opened_whole" CHECK (
        ("opened_until" IS NULL) = ("opened_by" IS NULL)
    )
);
