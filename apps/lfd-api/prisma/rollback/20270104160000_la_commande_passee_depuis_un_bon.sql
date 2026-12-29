-- RETOUR ARRIÈRE de 20270104160000_la_commande_passee_depuis_un_bon
-- (documentation/evenements/plan-bons-de-commande.md, § 5.3).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée » : redéployer ensuite cette version ne recrée rien, rejouer alors son
-- `migration.sql` à la main. Redéployer d'abord le code d'avant.
--
-- 🔴 Refuse dès qu'une commande est liée : le lien perdu, un bon se commanderait deux
-- fois. À jouer avant celui de `20270104110000`. Un refus ne change rien.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "events"."supply_order") THEN
    RAISE EXCEPTION 'Retour arrière refusé : des commandes sont liées à des bons.';
  END IF;

  DROP TABLE "events"."supply_order";
END $$;
