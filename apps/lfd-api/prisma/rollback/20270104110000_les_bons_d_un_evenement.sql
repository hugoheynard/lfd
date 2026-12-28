-- RETOUR ARRIÈRE de 20270104110000_les_bons_d_un_evenement
-- (documentation/evenements/plan-bons-de-commande.md, § 4).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors
-- son `migration.sql` à la main.
--
-- 🔴 Redéployer d'abord le code d'avant : le client Prisma de cette version lit
-- ces tables.
--
-- 🔴 Refuse de se jouer dès qu'un bon a été émis : un fournisseur l'a peut-être.
--
-- À jouer avant celui de `20270104100000`, dont il cite les tables.
--
-- Tout tient dans un seul bloc : un refus n'efface rien, même joué sans
-- `ON_ERROR_STOP`.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "events"."purchase_order") THEN
    RAISE EXCEPTION 'Retour arrière refusé : des bons de commande sont déjà émis.';
  END IF;

  DROP TABLE "events"."purchase_order";
  DROP FUNCTION "events"."purchase_order_guard"();
  DROP TABLE "events"."purchase_order_counter";
END $$;
