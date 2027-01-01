-- La couleur d'affiche d'un thème, et celle d'une soirée qui s'en écarte
-- (`documentation/folie-event/plan-habillage-du-site.md`, lot H4).
--
-- Additive : deux colonnes vides. `null` sur une soirée : celle de son thème ;
-- `null` partout : la couleur du site. Aucune ligne n'est réécrite.
--
-- Retour arrière : `ALTER TABLE … DROP COLUMN "poster_color"` sur les deux
-- tables (perd les couleurs choisies).

-- L'ajout prend un verrou bref : abandonner plutôt que de faire attendre la
-- vente derrière une transaction longue.
SET lock_timeout = '5s';

ALTER TABLE "folie_event"."theme"
  ADD COLUMN "poster_color" TEXT,
  ADD CONSTRAINT "theme_poster_color_hex" CHECK ("poster_color" ~ '^#[0-9a-f]{6}$');

ALTER TABLE "folie_event"."event"
  ADD COLUMN "poster_color" TEXT,
  ADD CONSTRAINT "event_poster_color_hex" CHECK ("poster_color" ~ '^#[0-9a-f]{6}$');
