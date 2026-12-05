-- RETOUR ARRIÈRE de 20261205140000_la_facture_rien_a_payer. MANUEL.
--
-- Retire le drapeau « rien à payer ». S'il existe déjà une facture
-- `nothing_due`, la retirer lui ferait perdre ce qui la distingue d'un avoir
-- (pas d'échéance) : le geste se décide avec Hugo, après avoir vérifié
-- `SELECT count(*) FROM "public"."invoice" WHERE "nothing_due"` = 0.

ALTER TABLE "public"."invoice" DROP CONSTRAINT "invoice_nothing_due_shape";
ALTER TABLE "public"."invoice" DROP COLUMN "nothing_due";
