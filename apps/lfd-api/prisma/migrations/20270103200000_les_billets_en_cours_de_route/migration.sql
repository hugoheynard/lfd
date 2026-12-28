-- « Billets en cours de route » : on peut encore en prendre une fois la soirée commencée,
-- jusqu'à sa fin (documentation/folie-event/tableau-de-bord.md). Sur l'événement, et sur
-- l'événement récurrent que ses dates recopient.
--
-- Faux partout : la vente s'arrête au début, comme aujourd'hui.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "sells_after_start" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "folie_event"."recurring_event"
  ADD COLUMN "sells_after_start" BOOLEAN NOT NULL DEFAULT false;
