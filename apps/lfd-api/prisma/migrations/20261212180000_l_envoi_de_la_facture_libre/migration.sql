-- L'ENVOI DE LA FACTURE LIBRE (lot L6c,
-- documentation/comptabilite/facturation/plan-facture-libre.md, § 2.12 nonies).
--
-- ADDITIVE, trois gestes :
--
-- 1. `one_off_buyer.email` : l'adresse d'un acheteur ponctuel, FACULTATIVE.
--    Nulle pour tout acheteur déjà saisi : sa facture ne part pas par e-mail,
--    son PDF se télécharge.
-- 2. `manual_invoice_settings.notice_sending` : l'envoi des factures libres
--    d'une société, `automatic` ou `manual`. Défaut `manual` : rien ne part
--    sans qu'on l'ait choisi. Une société sans ligne de réglages lit le même
--    défaut dans le code.
-- 3. `invoice_notice_hold.period_closes_at` devient NULLABLE : une facture
--    libre retenue n'a pas de clôture. Desserrer ne réécrit aucune ligne ; la
--    lecture des retenues d'une clôture filtre sur l'égalité, qu'une valeur
--    nulle ne satisfait jamais.
--
-- Retour arrière : `prisma/rollback/20261212180000_l_envoi_de_la_facture_libre.sql`.

SET lock_timeout = '5s';

ALTER TABLE "public"."one_off_buyer" ADD COLUMN "email" TEXT;

ALTER TABLE "public"."manual_invoice_settings"
    ADD COLUMN "notice_sending" TEXT NOT NULL DEFAULT 'manual';

ALTER TABLE "public"."manual_invoice_settings"
    ADD CONSTRAINT "manual_invoice_settings_notice_sending_known"
    CHECK ("notice_sending" IN ('automatic', 'manual'));

ALTER TABLE "public"."invoice_notice_hold" ALTER COLUMN "period_closes_at" DROP NOT NULL;
