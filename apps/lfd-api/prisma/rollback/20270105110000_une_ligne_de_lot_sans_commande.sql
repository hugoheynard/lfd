-- RETOUR ARRIÈRE de 20270105110000_une_ligne_de_lot_sans_commande
-- (documentation/comptabilite/facturation/plan-facture-libre-au-prelevement.md, P2a).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main.
--
-- 🔴 Redéployer d'abord le code d'avant.
--
-- 🔴 Refuse de se jouer dès qu'une ligne encaisse une facture libre : l'ancienne
-- contrainte refuserait la ligne, et l'écart du lot deviendrait faux.
SET lock_timeout = '5s';

DO $$
BEGIN
  -- Rien ne s'écrit entre le contrôle et le retrait des colonnes.
  LOCK TABLE "public"."collection_batch_line" IN ACCESS EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM "public"."collection_batch_line" WHERE "manual_invoice_count" > 0) THEN
    RAISE EXCEPTION 'Retour arrière refusé : un lot encaisse déjà une facture libre.';
  END IF;

  ALTER TABLE "public"."collection_batch_line"
      ADD CONSTRAINT "collection_batch_line_orders" CHECK (
          "order_count" >= 1 AND "prior_order_count" >= 0 AND "prior_order_count" <= "order_count"
      ),
      DROP CONSTRAINT "collection_batch_line_collects",
      DROP COLUMN "manual_invoices_cents",
      DROP COLUMN "manual_invoice_count";
END $$;
