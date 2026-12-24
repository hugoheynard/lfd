-- « Nécessite un plan de table », sur l'événement et sur l'événement récurrent que ses dates
-- recopient : documentation/folie-event/plan-des-salles.md.
--
-- Faux partout : aucun événement existant ne change, et aucun plan n'est touché.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "needs_seating_plan" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "folie_event"."recurring_event"
  ADD COLUMN "needs_seating_plan" BOOLEAN NOT NULL DEFAULT false;
