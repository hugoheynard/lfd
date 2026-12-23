-- L'âge minimum et les conditions d'entrée d'un événement de Folie Event :
-- documentation/folie-event/plan-outils-equipe.md, § 5.
--
-- Sur l'événement, et sur l'événement récurrent que ses dates recopient.
-- NULL partout : aucun événement existant ne change.

ALTER TABLE "folie_event"."event"
  ADD COLUMN "minimum_age" INTEGER,
  ADD COLUMN "entry_conditions" JSONB,
  ADD CONSTRAINT "event_minimum_age" CHECK ("minimum_age" BETWEEN 1 AND 99);

ALTER TABLE "folie_event"."recurring_event"
  ADD COLUMN "minimum_age" INTEGER,
  ADD COLUMN "entry_conditions" JSONB,
  ADD CONSTRAINT "recurring_event_minimum_age" CHECK ("minimum_age" BETWEEN 1 AND 99);
