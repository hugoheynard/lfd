-- LES OUVERTURES DE COMPTE AU COMPTOIR — deux interrupteurs :
-- « Compte au comptoir » et « Nouveau prospect »
-- (documentation/comptes-client/plan-comptes-du-comptoir.md, § 3.8).
--
-- Une ligne au plus, clé `counter`. Aucune ligne n'est posée : ligne absente =
-- les deux ouverts, ce que le comptoir fait aujourd'hui.
--
-- ADDITIVE : une table neuve, sans clé étrangère.

CREATE TABLE "public"."counter_opening_settings" (
    "key" TEXT NOT NULL,
    "counter_accounts_enabled" BOOLEAN NOT NULL,
    "prospects_enabled" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_staff_id" TEXT NOT NULL,

    CONSTRAINT "counter_opening_settings_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "counter_opening_settings_single" CHECK ("key" = 'counter')
);
