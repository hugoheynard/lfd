-- RETOUR ARRIÈRE de 20270104100000_les_lignes_d_un_evenement
-- (documentation/evenements/plan-bons-de-commande.md, § 3.4).
--
-- 🔴 NON APPLIQUÉ, et Prisma ne le lit pas. La migration reste inscrite
-- « appliquée ».
--
-- 🔴 Redéployer d'abord le code d'avant : le client Prisma de cette version lit
-- ces tables et cette colonne.
--
-- 🔴 Efface les lignes, les fournisseurs et les clients sans compte déjà saisis :
-- le script refuse de se jouer dès qu'une de ces trois tables porte une ligne.
--
-- Redéployer ensuite cette version ne recrée rien, la migration étant déjà
-- inscrite : rejouer alors son `migration.sql` à la main.
--
-- 🔴 Jouer d'abord le retour arrière des bons (`20270104110000`), s'il est appliqué :
-- ses bons citent les fournisseurs.
--
-- Tout tient dans un seul bloc : un refus n'efface rien, même joué sans
-- `ON_ERROR_STOP`.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "events"."event_line")
    OR EXISTS (SELECT 1 FROM "events"."supplier")
    OR EXISTS (SELECT 1 FROM "events"."event_contact") THEN
    RAISE EXCEPTION 'Retour arrière refusé : des lignes, des fournisseurs ou des clients sans compte sont déjà saisis.';
  END IF;

  DROP TABLE "events"."event_line";
  DROP TABLE "events"."supplier";
  DROP TABLE "events"."event_contact";
  ALTER TABLE "events"."event_order" DROP COLUMN "lines_revision";
END $$;
