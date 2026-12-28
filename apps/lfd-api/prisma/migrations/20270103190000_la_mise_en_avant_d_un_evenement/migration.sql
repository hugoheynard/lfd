-- « Mettre en avant » : l'événement prend la grande affiche de « La semaine »
-- (documentation/folie-event/tableau-de-bord.md). Faux partout : rien ne change.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
