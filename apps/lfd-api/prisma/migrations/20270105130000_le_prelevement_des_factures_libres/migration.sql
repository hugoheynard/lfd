-- « Au compte » pour un client prélevé s'ouvre société par société, au réglage de
-- la facture libre (`plan-facture-libre-au-prelevement.md`, § 10). Fermé par
-- défaut : le mandat signé doit couvrir ce qui n'est pas une commande, et seule la
-- comptabilité peut l'affirmer. Additif.
SET lock_timeout = '5s';

ALTER TABLE "public"."manual_invoice_settings"
    ADD COLUMN "direct_debit_open" BOOLEAN NOT NULL DEFAULT false;
