-- RETOUR ARRIÈRE de 20270106100000_le_motif_et_le_retrait_d_un_impaye
-- (documentation/comptabilite/facturation/refonte-recap-des-factures/README.md).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main.
--
-- 🔴 Redéployer d'abord le code d'avant.
--
-- D'ABORD, les pièces dont l'impayé a été retiré : une API d'avant les lit
-- « payées », même sous un rejet bancaire ou une carte non réglée.
--
--   SELECT invoice_id FROM (
--     SELECT DISTINCT ON (invoice_id) invoice_id, state
--     FROM public.invoice_payment_declaration
--     ORDER BY invoice_id, declared_at DESC, id DESC
--   ) derniere WHERE state = 'withdrawn';
--
-- Pour chacune qui est vraiment impayée, redéclarer « impayée » à l'écran. Le
-- registre est en ajout seul : on n'efface pas un retrait.
--
-- PERTE : les motifs saisis disparaissent avec la colonne. La laisser en place
-- ne gêne pas une API d'avant, et c'est le choix à préférer.
--
-- L'ancien CHECK (`unpaid`, `paid`) ne se repose pas : il échouerait dès qu'un
-- `withdrawn` existe. Le CHECK élargi reste.

SET lock_timeout = '5s';

ALTER TABLE "public"."invoice_payment_declaration"
    DROP CONSTRAINT "invoice_payment_declaration_reason_known",
    DROP COLUMN "reason";
