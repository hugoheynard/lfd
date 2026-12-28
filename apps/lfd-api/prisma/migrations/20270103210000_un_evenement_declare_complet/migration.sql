-- « Complet » : l'équipe arrête la vente au public, même s'il reste des places
-- (documentation/folie-event/tableau-de-bord.md). Faux partout : rien ne change.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "sold_out" BOOLEAN NOT NULL DEFAULT false;
