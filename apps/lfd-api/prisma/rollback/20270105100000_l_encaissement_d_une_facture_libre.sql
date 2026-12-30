-- RETOUR ARRIÈRE de 20270105100000_l_encaissement_d_une_facture_libre
-- (documentation/comptabilite/facturation/plan-facture-libre-au-prelevement.md, P1).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main.
--
-- 🔴 Redéployer d'abord le code d'avant.
--
-- 🔴 Refuse de se jouer dès qu'une facture y est suivie : la table dit
-- lesquelles sont déjà prélevées, et la perdre les ferait prélever deux fois.
SET lock_timeout = '5s';

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "public"."invoice_collection") THEN
    RAISE EXCEPTION 'Retour arrière refusé : des factures libres sont suivies au prélèvement.';
  END IF;

  DROP TABLE "public"."invoice_collection";
  DROP TYPE "public"."InvoiceCollectionState";
END $$;
