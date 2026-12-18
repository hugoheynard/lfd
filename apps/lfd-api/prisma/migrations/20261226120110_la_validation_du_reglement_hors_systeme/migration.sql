-- ───────────────────────────────────────────────────────────────────────────
-- LA VALIDATION DU RÈGLEMENT HORS SYSTÈME — les deux CHECK posés `NOT VALID`
-- par 20261226120100 sont validés ici, dans un dossier à part.
--
-- Prisma envoie un dossier comme un seul lot, donc une seule transaction : le
-- verrou `ACCESS EXCLUSIVE` de l'`ADD CONSTRAINT` y serait gardé pendant le
-- parcours. Seul ici, `VALIDATE` parcourt `orders` sous `SHARE UPDATE
-- EXCLUSIVE`, qui laisse lire et écrire. Aucune ligne existante ne porte de
-- lieu neuf : la validation ne refuse rien.
--
-- Retour arrière : aucun à jouer ; celui de 20261226120100 retire les CHECK.
-- ───────────────────────────────────────────────────────────────────────────

SET lock_timeout = '5s';

ALTER TABLE "public"."orders" VALIDATE CONSTRAINT "orders_third_party_shape";
ALTER TABLE "public"."orders" VALIDATE CONSTRAINT "orders_no_show_outside_us";
